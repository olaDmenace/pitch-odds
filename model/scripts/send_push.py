"""Push notifications via Expo: daily digest ping + kickoff alerts for followed teams.

Run from model/:  uv run python scripts/send_push.py [mode]   (mode: digest | kickoff | both)

Dormant until push_tokens has rows; always best-effort. Digest: one ping per device per day
("today's predictions are live"), sent by the daily pipeline after predictions. Kickoff: for
matches starting 2-3 hours out whose home/away team is followed, notify the followers — sent by
both the daily and 3-hourly jobs; the 1-hour window against the 3-hour cadence keeps duplicates
rare and harmless.
"""

from __future__ import annotations

import logging
import os
import sys
from datetime import UTC, datetime, timedelta

import httpx

from pitchodds.config import Settings
from pitchodds.db import make_client

logger = logging.getLogger("pitchodds.push")
EXPO = "https://exp.host/--/api/v2/push/send"
SITE = os.getenv("SITE_URL", "https://pitchodds.app")


def _send(messages: list[dict]) -> int:
    sent = 0
    with httpx.Client(timeout=30.0) as http:
        for i in range(0, len(messages), 100):
            batch = messages[i : i + 100]
            try:
                r = http.post(EXPO, json=batch)
                if r.status_code == 200:
                    sent += len(batch)
                else:
                    logger.warning("expo push %d: %s", r.status_code, r.text[:150])
            except httpx.HTTPError as exc:
                logger.warning("expo push failed: %s", exc)
    return sent


def digest(db) -> int:
    now = datetime.now(UTC)
    fixtures = (
        db.table("matches")
        .select("id", count="exact")
        .in_("status", ["SCHEDULED", "TIMED"])
        .gte("utc_date", now.isoformat())
        .lte("utc_date", (now + timedelta(hours=24)).isoformat())
        .execute()
    )
    n = fixtures.count or 0
    if n == 0:
        return 0
    rows = db.table("push_tokens").select("token").limit(5000).execute().data
    body = f"{n} fixtures in the next 24h - calibrated probabilities, never tips."
    return _send(
        [
            {
                "to": r["token"],
                "title": "Today's predictions are live",
                "body": body,
                "sound": "default",
            }
            for r in rows
        ]
    )


def kickoff(db) -> int:
    now = datetime.now(UTC)
    matches = (
        db.table("matches")
        .select("id, home_team_id, away_team_id, utc_date")
        .in_("status", ["SCHEDULED", "TIMED"])
        .gte("utc_date", (now + timedelta(hours=2)).isoformat())
        .lte("utc_date", (now + timedelta(hours=3)).isoformat())
        .execute()
        .data
    )
    if not matches:
        return 0
    team_ids = sorted({m["home_team_id"] for m in matches} | {m["away_team_id"] for m in matches})
    follows = (
        db.table("team_follows")
        .select("profile_id, team_id")
        .in_("team_id", team_ids)
        .execute()
        .data
    )
    if not follows:
        return 0
    profile_ids = sorted({f["profile_id"] for f in follows})
    # Pro perk: kickoff alerts go to members (active/trialing) and admins only. The daily
    # digest stays free for everyone — growth stays ungated, personalisation is the perk.
    subs = (
        db.table("subscriptions")
        .select("profile_id, status, current_period_end")
        .in_("profile_id", profile_ids)
        .in_("status", ["active", "trialing"])
        .execute()
        .data
    )
    entitled = {
        s["profile_id"]
        for s in subs
        if s.get("current_period_end") is None or s["current_period_end"] > now.isoformat()
    }
    admins = (
        db.table("profiles").select("id").in_("id", profile_ids).eq("role", "admin").execute().data
    )
    entitled |= {a["id"] for a in admins}
    # Free Pro passes count too: a running pass IS Pro for its 24 hours, perks included.
    passes = (
        db.table("profiles")
        .select("id")
        .in_("id", profile_ids)
        .gt("pro_pass_until", now.isoformat())
        .execute()
        .data
    )
    entitled |= {p["id"] for p in passes}
    profile_ids = [p for p in profile_ids if p in entitled]
    if not profile_ids:
        return 0
    follows = [f for f in follows if f["profile_id"] in entitled]
    tokens = (
        db.table("push_tokens")
        .select("token, profile_id")
        .in_("profile_id", profile_ids)
        .execute()
        .data
    )
    by_profile: dict[str, list[str]] = {}
    for t in tokens:
        by_profile.setdefault(t["profile_id"], []).append(t["token"])
    teams = db.table("teams").select("id, name, short_name").in_("id", team_ids).execute().data
    names = {t["id"]: (t["short_name"] or t["name"]) for t in teams}
    messages = []
    for m in matches:
        when = datetime.fromisoformat(m["utc_date"].replace("Z", "+00:00")).strftime("%H:%M")
        title = f"{names.get(m['home_team_id'], '?')} vs {names.get(m['away_team_id'], '?')}"
        for f in follows:
            if f["team_id"] in (m["home_team_id"], m["away_team_id"]):
                for tok in by_profile.get(f["profile_id"], []):
                    messages.append(
                        {
                            "to": tok,
                            "title": title,
                            "body": f"Kicks off {when} UTC - see the model's read first.",
                            "data": {"url": f"{SITE}/match/{m['id']}"},
                            "sound": "default",
                        }
                    )
    return _send(messages)


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    mode = sys.argv[1] if len(sys.argv) > 1 else "both"
    db = make_client(Settings.from_env())
    total = 0
    if mode in ("digest", "both"):
        total += digest(db)
    if mode in ("kickoff", "both"):
        total += kickoff(db)
    logger.info("Push done (%s): %d notifications sent.", mode, total)


if __name__ == "__main__":
    main()
