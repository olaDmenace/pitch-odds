"""Post the day's predictions digest to the PitchOdds Telegram channel.

Run from model/:  uv run python scripts/post_telegram.py [mode]   (mode: digest | kickoff)

No-ops politely until TELEGRAM_BOT_TOKEN is set (create a bot via @BotFather, then add it as an
administrator of the channel with "Post messages" permission). The channel is public:
https://t.me/pitchOddsPredictions

The digest is the same honest content as the site — calibrated probabilities with the standard
"not betting advice" framing, never tips. One message per daily run: up to DIGEST_SIZE fixtures
kicking off in the next 24h, soonest first, each linking to its match page.
"""

from __future__ import annotations

import logging
import os
from datetime import UTC, datetime, timedelta

import httpx

from pitchodds.config import Settings
from pitchodds.db import make_client

logger = logging.getLogger("pitchodds.telegram")

CHANNEL = os.getenv("TELEGRAM_CHANNEL", "@pitchOddsPredictions")
SITE = os.getenv("SITE_URL", "https://pitch-odds.vercel.app")
DIGEST_SIZE = 8


def _todays_fixtures(db) -> list[dict]:
    now = datetime.now(UTC)
    matches = (
        db.table("matches")
        .select("id, competition_id, home_team_id, away_team_id, utc_date")
        .in_("status", ["SCHEDULED", "TIMED"])
        .gte("utc_date", now.isoformat())
        .lte("utc_date", (now + timedelta(hours=24)).isoformat())
        .order("utc_date")
        .limit(60)
        .execute()
        .data
    )
    if not matches:
        return []
    ids = [m["id"] for m in matches]
    preds = (
        db.table("predictions")
        .select("match_id, p_home, p_draw, p_away")
        .in_("match_id", ids)
        .order("id", desc=True)
        .limit(1000)
        .execute()
        .data
    )
    latest: dict[int, dict] = {}
    for p in preds:
        latest.setdefault(p["match_id"], p)
    team_ids = sorted({m["home_team_id"] for m in matches} | {m["away_team_id"] for m in matches})
    teams = {
        t["id"]: (t["short_name"] or t["name"])
        for t in db.table("teams").select("id, name, short_name").in_("id", team_ids).execute().data
    }
    out = []
    for m in matches:
        p = latest.get(m["id"])
        if p is None:
            continue
        out.append(
            {
                "id": m["id"],
                "when": datetime.fromisoformat(m["utc_date"].replace("Z", "+00:00")),
                "home": teams.get(m["home_team_id"], "?"),
                "away": teams.get(m["away_team_id"], "?"),
                "p": p,
            }
        )
    return out[:DIGEST_SIZE]


def _digest(fixtures: list[dict]) -> str:
    lines = ["<b>Today on PitchOdds</b> — calibrated probabilities, not tips.\n"]
    for f in fixtures:
        pct = lambda x: f"{round(x * 100)}%"  # noqa: E731
        hhmm = f["when"].strftime("%H:%M")
        lines.append(
            f"⚽ <b>{f['home']}</b> vs <b>{f['away']}</b> ({hhmm} UTC)\n"
            f"   {pct(f['p']['p_home'])} / {pct(f['p']['p_draw'])} / {pct(f['p']['p_away'])} · "
            f'<a href="{SITE}/match/{f["id"]}">full breakdown</a>'
        )
    lines.append(
        f'\n📊 Every prediction is scored publicly — <a href="{SITE}/results">track record</a>. '
        "Not betting advice."
    )
    return "\n".join(lines)


def _kickoff_fixtures(db) -> list[dict]:
    """Matches kicking off 2-3h out with their latest prediction — the channel's kickoff alert.
    The 1-hour window against an hourly/3-hourly cadence keeps duplicates rare."""
    now = datetime.now(UTC)
    matches = (
        db.table("matches")
        .select("id, home_team_id, away_team_id, utc_date")
        .in_("status", ["SCHEDULED", "TIMED"])
        .gte("utc_date", (now + timedelta(hours=2)).isoformat())
        .lte("utc_date", (now + timedelta(hours=3)).isoformat())
        .order("utc_date")
        .limit(20)
        .execute()
        .data
    )
    if not matches:
        return []
    ids = [m["id"] for m in matches]
    preds = (
        db.table("predictions")
        .select("match_id, p_home, p_draw, p_away")
        .in_("match_id", ids)
        .order("id", desc=True)
        .limit(500)
        .execute()
        .data
    )
    latest: dict[int, dict] = {}
    for pr in preds:
        latest.setdefault(pr["match_id"], pr)
    team_ids = sorted({m["home_team_id"] for m in matches} | {m["away_team_id"] for m in matches})
    teams = db.table("teams").select("id, name, short_name").in_("id", team_ids).execute().data
    names = {t["id"]: (t["short_name"] or t["name"]) for t in teams}
    out = []
    for m in matches:
        pr = latest.get(m["id"])
        if pr is None:
            continue
        out.append(
            {
                "id": m["id"],
                "when": datetime.fromisoformat(m["utc_date"].replace("Z", "+00:00")),
                "home": names.get(m["home_team_id"], "?"),
                "away": names.get(m["away_team_id"], "?"),
                "p": pr,
            }
        )
    return out


def _kickoff_message(fixtures: list[dict]) -> str:
    lines = ["<b>Kicking off soon</b> \u23f1"]
    for f in fixtures:
        pct = lambda x: f"{round(x * 100)}%"  # noqa: E731
        lines.append(
            f"\u26bd <b>{f['home']}</b> vs <b>{f['away']}</b> "
            f"({f['when'].strftime('%H:%M')} UTC)\n"
            f"   {pct(f['p']['p_home'])} / {pct(f['p']['p_draw'])} / {pct(f['p']['p_away'])} "
            f'\u00b7 <a href="{SITE}/match/{f["id"]}">the model\'s read</a>'
        )
    lines.append("\nCalibrated probabilities \u2014 never betting advice.")
    return "\n".join(lines)


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    if not token:
        logger.info("TELEGRAM_BOT_TOKEN not set — Telegram digest skipped (add it to activate).")
        return

    import sys

    mode = sys.argv[1] if len(sys.argv) > 1 else "digest"
    db = make_client(Settings.from_env())
    if mode == "kickoff":
        fixtures = _kickoff_fixtures(db)
        if not fixtures:
            logger.info("No kickoffs in the 2-3h window — nothing to post.")
            return
        text = _kickoff_message(fixtures)
    else:
        fixtures = _todays_fixtures(db)
        if not fixtures:
            logger.info("No fixtures with predictions in the next 24h — nothing to post.")
            return
        text = _digest(fixtures)

    resp = httpx.post(
        f"https://api.telegram.org/bot{token}/sendMessage",
        json={
            "chat_id": CHANNEL,
            "text": text,
            "parse_mode": "HTML",
            "disable_web_page_preview": True,
        },
        timeout=30.0,
    )
    if resp.status_code != 200:
        raise SystemExit(f"Telegram post failed: {resp.status_code} {resp.text[:200]}")
    logger.info("Posted digest with %d fixtures to %s", len(fixtures), CHANNEL)


if __name__ == "__main__":
    main()
