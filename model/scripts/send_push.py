"""Push notifications via Expo: digest ping, kickoff alerts, slip drops and slip results.

Run from model/:  uv run python scripts/send_push.py [mode]
  mode: digest | kickoff | both | slips | slips_results

Dormant until push_tokens has rows; always best-effort. Digest: one ping per device per day
("today's predictions are live"), sent by the daily pipeline after predictions. Kickoff: for
matches starting 2-3 hours out whose home/away team is followed, notify the followers (the
minute-accurate kickoff push lives in the Supabase live-tick function; this is the batch
fallback). Slips: members-only "today's slips are live" ping after the morning build —
teaser only, never the legs (the mystery stays paid). Slips_results: settled-slip receipts
to every device — the public record is the ad, same posture as the public Telegram channel.
"""

from __future__ import annotations

import logging
import os
import sys
from collections import Counter
from datetime import UTC, datetime, timedelta

import httpx

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.push import summarise_tickets

logger = logging.getLogger("pitchodds.push")
EXPO = "https://exp.host/--/api/v2/push/send"
SITE = os.getenv("SITE_URL", "https://pitchodds.app")


def _send(messages: list[dict], db=None) -> int:
    """Send in batches of 100. Returns how many messages Expo accepted, not how many were
    posted: a 200 can still carry a refusal per message, and those are logged by reason.
    Tokens Expo reports as dead are removed when `db` is given."""
    sent = 0
    errors: Counter[str] = Counter()
    dead: list[str] = []
    with httpx.Client(timeout=30.0) as http:
        for i in range(0, len(messages), 100):
            batch = messages[i : i + 100]
            try:
                r = http.post(EXPO, json=batch)
                if r.status_code != 200:
                    logger.warning("expo push %d: %s", r.status_code, r.text[:150])
                    continue
                tickets = r.json().get("data")
                summary = summarise_tickets(
                    [m["to"] for m in batch], tickets if isinstance(tickets, list) else []
                )
                sent += summary.accepted
                errors.update(summary.errors)
                dead.extend(summary.dead_tokens)
            except (httpx.HTTPError, ValueError) as exc:
                logger.warning("expo push failed: %s", exc)
    for reason, n in errors.most_common():
        logger.warning("expo refused %d message(s): %s", n, reason)
    if dead and db is not None:
        try:
            db.table("push_tokens").delete().in_("token", sorted(set(dead))).execute()
            logger.info("removed %d dead push token(s)", len(set(dead)))
        except Exception as exc:  # noqa: BLE001 - best-effort cleanup, never fail the send
            logger.warning("could not remove dead tokens: %s", exc)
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
        ],
        db,
    )


def _entitled_ids(db, now: datetime, profile_ids: list[str] | None = None) -> set[str]:
    """Profiles currently entitled to Pro perks: active/trialing subs, admins, running passes."""

    def _scope(q):
        return q.in_("id", profile_ids) if profile_ids is not None else q

    subs_q = (
        db.table("subscriptions")
        .select("profile_id, current_period_end")
        .in_("status", ["active", "trialing"])
    )
    if profile_ids is not None:
        subs_q = subs_q.in_("profile_id", profile_ids)
    subs = subs_q.execute().data
    entitled = {
        s["profile_id"]
        for s in subs
        if s.get("current_period_end") is None or s["current_period_end"] > now.isoformat()
    }
    admins = _scope(db.table("profiles").select("id").eq("role", "admin")).execute().data
    entitled |= {a["id"] for a in admins}
    passes = (
        _scope(db.table("profiles").select("id").gt("pro_pass_until", now.isoformat()))
        .execute()
        .data
    )
    entitled |= {p["id"] for p in passes}
    return entitled


def _slip_name(target: float) -> str:
    if target == 2:
        return "The Banker"
    return f"{target:g}-odds slip" if target else "Best of the day"


def _no_slip_note(db, now: datetime) -> tuple[str, str]:
    """Title + body explaining an empty slip day: season break vs thin slate."""
    fixtures24 = (
        db.table("matches")
        .select("id", count="exact")
        .in_("status", ["SCHEDULED", "TIMED"])
        .gte("utc_date", now.isoformat())
        .lte("utc_date", (now + timedelta(hours=24)).isoformat())
        .execute()
        .count
        or 0
    )
    if fixtures24 > 0:
        return (
            "No slips today",
            f"{fixtures24} fixture(s) on the slate, but not enough confident legs for an "
            "honest slip. We never pad a slip to fill a day.",
        )
    nxt = (
        db.table("matches")
        .select("utc_date, competition_id")
        .in_("status", ["SCHEDULED", "TIMED"])
        .gte("utc_date", now.isoformat())
        .order("utc_date")
        .limit(1)
        .execute()
        .data
    )
    if not nxt:
        return ("No slips today", "No fixtures in our competitions right now — back soon.")
    when = datetime.fromisoformat(nxt[0]["utc_date"].replace("Z", "+00:00"))
    comp = db.table("competitions").select("name").eq("id", nxt[0]["competition_id"]).execute().data
    comp_name = comp[0]["name"] if comp else None
    day = when.strftime("%A %d %B")
    return (
        "Season break — no slips today",
        f"No fixtures in our competitions today. Next slate: {day}"
        + (f" ({comp_name})" if comp_name else "")
        + " — slips return that morning.",
    )


def _drop_message(names: list[str], entitled: bool, passes: int) -> tuple[str, str]:
    """Per-tier wording for the morning drop. Members get the teaser; free accounts get the
    honest tease — passes first, proof second. Never the legs, never a no-slip ping (the
    'members got something, you didn't' framing is only truthful on days something exists)."""
    if entitled:
        title = f"Today's slip{'s are' if len(names) > 1 else ' is'} live"
        return (
            title,
            f"{', '.join(names)} — built from this morning's odds. See the legs before kickoff.",
        )
    if passes > 0:
        pass_txt = f"{passes} free Pro pass{'es' if passes != 1 else ''}"
        return (
            "Members just got today's slips",
            f"You have {pass_txt} — one tap shows you the legs before kickoff.",
        )
    return (
        "Members just got today's slips",
        "The record shows how they land — every win and loss is public.",
    )


def slips(db) -> int:
    """Morning slip-day push, tiered by account. Slip days: members get the drop teaser,
    free accounts get the conversion tease (worded around their remaining passes). No-slip
    days: an honest explanation to members only — free users are never pinged about nothing."""
    now = datetime.now(UTC)
    rows = (
        db.table("daily_slips")
        .select("target_odds, combined_odds")
        .eq("slip_date", now.date().isoformat())
        .eq("status", "pending")
        .execute()
        .data
    )
    if rows:
        linked = (
            db.table("push_tokens")
            .select("token, profile_id")
            .not_.is_("profile_id", "null")
            .execute()
            .data
        )
        if not linked:
            return 0
        pids = sorted({t["profile_id"] for t in linked})
        entitled = _entitled_ids(db, now, pids)
        passes_rows = db.table("profiles").select("id, pro_passes").in_("id", pids).execute().data
        passes = {p["id"]: p.get("pro_passes") or 0 for p in passes_rows}
        names = [_slip_name(r["target_odds"]) for r in rows]
        messages = []
        for t in linked:
            pid = t["profile_id"]
            title, body = _drop_message(names, pid in entitled, passes.get(pid, 0))
            messages.append(
                {
                    "to": t["token"],
                    "title": title,
                    "body": body,
                    "data": {"url": f"{SITE}/slips"},
                    "sound": "default",
                }
            )
        return _send(messages, db)

    entitled = _entitled_ids(db, now)
    if not entitled:
        return 0
    tokens = (
        db.table("push_tokens")
        .select("token, profile_id")
        .in_("profile_id", sorted(entitled))
        .execute()
        .data
    )
    if not tokens:
        return 0
    title, body = _no_slip_note(db, now)
    return _send(
        [
            {
                "to": t["token"],
                "title": title,
                "body": body,
                "data": {"url": f"{SITE}/slips"},
                "sound": "default",
            }
            for t in tokens
        ],
        db,
    )


def slips_results(db) -> int:
    """Settled-slip receipts to every device — wins AND losses, the public record's voice."""
    now = datetime.now(UTC)
    window_min = int(os.getenv("RESULTS_WINDOW_MIN", "70"))
    cutoff = (now - timedelta(minutes=window_min)).isoformat()
    rows = (
        db.table("daily_slips")
        .select("target_odds, combined_odds, status, legs_won, legs")
        .in_("status", ["won", "lost"])
        .gte("settled_at", cutoff)
        .execute()
        .data
    )
    if not rows:
        return 0
    won = [r for r in rows if r["status"] == "won"]
    parts = [
        f"{_slip_name(r['target_odds'])} ({r['combined_odds']:.2f}x) "
        f"{'WON' if r['status'] == 'won' else 'LOST'}"
        for r in rows
    ]
    body = " · ".join(parts) + " — every result on the public record."
    tokens = db.table("push_tokens").select("token").limit(5000).execute().data
    return _send(
        [
            {
                "to": t["token"],
                "title": f"Slips settled: {len(won)} of {len(rows)} landed",
                "body": body,
                "data": {"url": f"{SITE}/slips"},
                "sound": "default",
            }
            for t in tokens
        ],
        db,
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
    # Pro perk: kickoff alerts go to members, admins and running-pass holders only. The
    # daily digest stays free for everyone — growth stays ungated, personalisation is the perk.
    entitled = _entitled_ids(db, now, profile_ids)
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
    return _send(messages, db)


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
    if mode == "slips":
        total += slips(db)
    if mode == "slips_results":
        total += slips_results(db)
    logger.info("Push done (%s): %d notifications accepted by Expo.", mode, total)


if __name__ == "__main__":
    main()
