"""Post the day's predictions digest to the PitchOdds Telegram channel.

Run from model/:  uv run python scripts/post_telegram.py [mode]   (mode: digest | kickoff | results)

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
from pitchodds.eval.scoring import lean_1x2
from pitchodds.slips import lands_text

logger = logging.getLogger("pitchodds.telegram")

CHANNEL = os.getenv("TELEGRAM_CHANNEL", "@pitchOddsPredictions")
# Private members-only channel (Pro perk). Slip DROPS go here; slip RESULTS go public — the
# record is public by contract, and a settled slip is the channel's best honest advert.
PREMIUM_CHANNEL = os.getenv("TELEGRAM_PREMIUM_CHANNEL", "").strip()
if PREMIUM_CHANNEL.isdigit():  # channel ids are negative (-100...); tolerate a dropped minus
    PREMIUM_CHANNEL = f"-{PREMIUM_CHANNEL}"
SITE = os.getenv("SITE_URL", "https://pitchodds.app")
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


def _fresh_results(db) -> list[dict]:
    """Matches scored since the last run — final result vs the model's pre-match call.

    Keyed on prediction_scores.scored_at so each hourly tick only posts what it just scored;
    RESULTS_WINDOW_MIN (default 70, hourly cadence + slack) widens the window for catch-up runs.
    """
    window_min = int(os.getenv("RESULTS_WINDOW_MIN", "70"))
    since = (datetime.now(UTC) - timedelta(minutes=window_min)).isoformat()
    scores = (
        db.table("prediction_scores")
        .select("match_id, p_home, p_draw, p_away, home_goals, away_goals, hit_1x2, scored_at")
        .gte("scored_at", since)
        .order("scored_at")
        .limit(20)
        .execute()
        .data
    )
    if not scores:
        return []
    ids = [s["match_id"] for s in scores]
    matches = (
        db.table("matches").select("id, home_team_id, away_team_id").in_("id", ids).execute().data
    )
    by_id = {m["id"]: m for m in matches}
    team_ids = sorted({m["home_team_id"] for m in matches} | {m["away_team_id"] for m in matches})
    teams = db.table("teams").select("id, name, short_name").in_("id", team_ids).execute().data
    names = {t["id"]: (t["short_name"] or t["name"]) for t in teams}
    out = []
    for s in scores:
        m = by_id.get(s["match_id"])
        if m is None:
            continue
        out.append(
            {
                "id": s["match_id"],
                "home": names.get(m["home_team_id"], "?"),
                "away": names.get(m["away_team_id"], "?"),
                "s": s,
            }
        )
    return out


def _results_message(results: list[dict]) -> str:
    """Full time vs what the model said before kickoff — hits and misses alike."""
    lines = ["<b>Full time</b> — how the model's pre-match read held up:"]
    for r in results:
        s = r["s"]
        probs = {"home": s["p_home"], "draw": s["p_draw"], "away": s["p_away"]}
        # The call that was shown and scored, not the bare top side: with no clear favourite it
        # was "too close to call", which counts as landed on a draw. Naming the top side made a
        # 0-0 read as a correct call that the away team would win.
        call, kind = lean_1x2(s["p_home"], s["p_draw"], s["p_away"])
        if kind == "tight":
            said = "too close to call"
        else:
            call_label = {"home": r["home"], "draw": "Draw", "away": r["away"]}[call]
            said = f"{call_label} {round(probs[call] * 100)}%"
        mark = "✅" if s["hit_1x2"] else "❌"
        lines.append(
            f"{mark} <b>{r['home']} {s['home_goals']}-{s['away_goals']} {r['away']}</b>\n"
            f"   model said {said} "
            f'· <a href="{SITE}/match/{r["id"]}">the full read</a>'
        )
    lines.append(
        f"\n\U0001f4ca Every prediction scored, misses included — "
        f'<a href="{SITE}/results">track record</a>.'
    )
    return "\n".join(lines)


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


def _slip_names(db, slips: list[dict]) -> dict[int, str]:
    """match_id -> 'Home v Away' for every leg in the given slips."""
    ids = sorted({leg["match_id"] for s in slips for leg in s["legs"]})
    if not ids:
        return {}
    matches = (
        db.table("matches").select("id, home_team_id, away_team_id").in_("id", ids).execute().data
    )
    team_ids = sorted({m["home_team_id"] for m in matches} | {m["away_team_id"] for m in matches})
    teams = db.table("teams").select("id, name, short_name").in_("id", team_ids).execute().data
    names = {t["id"]: (t["short_name"] or t["name"]) for t in teams}
    return {
        m["id"]: f'{names.get(m["home_team_id"], "?")} v {names.get(m["away_team_id"], "?")}'
        for m in matches
    }


def _leg_line(leg: dict, names: dict[int, str]) -> str:
    label = names.get(leg["match_id"], f'Match #{leg["match_id"]}')
    if leg["market"] == "1x2":
        pick = {"home": "home win", "draw": "draw", "away": "away win"}[leg["pick"]]
    elif leg["market"] == "btts":
        # Its own branch: BTTS legs used to fall through and post as "under 2.5 goals".
        pick = "both teams to score" if leg["pick"] == "yes" else "both teams to score: no"
    elif leg["market"] == "ou25":
        pick = "over 2.5 goals" if leg["pick"] == "over" else "under 2.5 goals"
    else:
        pick = f'{leg["market"]}: {leg["pick"]}'
    void = " · VOID, match not played" if leg.get("result") == "void" else ""
    return (
        f'• {label} — {pick} @{leg["book_odds"]:.2f} (model {round(leg["model_p"] * 100)}%){void}'
    )


def _slip_title(s: dict) -> str:
    if s["target_odds"] == 2:
        return "The Banker"
    return f'{s["target_odds"]}-odds slip' if s["target_odds"] else "Best of the day"


def _todays_slips(db, include_banker: bool = True) -> list[dict]:
    q = (
        db.table("daily_slips")
        .select("id, slip_date, target_odds, legs, combined_odds, model_prob")
        .eq("status", "pending")
        .order("target_odds")
        .limit(5)
    )
    if not include_banker:
        q = q.neq("target_odds", 2)
    return q.execute().data


def _slips_message(slips: list[dict], names: dict[int, str], members: bool) -> str:
    lines = ["<b>Today's slips</b> \U0001f39f" + (" (members)" if members else "")]
    for s in slips:
        lines.append(
            f'\n<b>{_slip_title(s)}</b> · {s["combined_odds"]:.2f}x combined · '
            f'model says {round(s["model_prob"] * 100)}% — {lands_text(s["model_prob"])}'
        )
        lines.extend(_leg_line(leg, names) for leg in s["legs"])
    if not members:
        lines.append(
            "\n\U0001f512 Members also get <b>The Banker</b> — the short, high-probability "
            f'slip built to land most days. <a href="{SITE}/account">PitchOdds Pro</a>.'
        )
    lines.append(
        f'\n<a href="{SITE}/slips">Full details</a> · every slip settles publicly, '
        "wins and losses alike. Never betting advice."
    )
    return "\n".join(lines)


def _settled_slips(db) -> list[dict]:
    """Slips settled since the last hourly run (same window pattern as match results)."""
    window_min = int(os.getenv("RESULTS_WINDOW_MIN", "70"))
    since = (datetime.now(UTC) - timedelta(minutes=window_min)).isoformat()
    return (
        db.table("daily_slips")
        .select("id, slip_date, target_odds, legs, combined_odds, model_prob, status, legs_won")
        .in_("status", ["won", "lost"])
        .gte("settled_at", since)
        .limit(6)
        .execute()
        .data
    )


def _slips_results_message(slips: list[dict], names: dict[int, str]) -> str:
    lines = ["<b>Slip settled</b> — the record, misses included:"]
    for s in slips:
        mark = "✅ WON" if s["status"] == "won" else "❌ LOST"
        # A leg whose match was not played is void: the slip settled on the rest, at their odds.
        void = sum(leg.get("result") == "void" for leg in s["legs"])
        note = f" · {void} void, settled at reduced odds" if void else ""
        lines.append(
            f'\n{mark} — <b>{_slip_title(s)}</b> ({s["combined_odds"]:.2f}x) · '
            f'{s["legs_won"]}/{len(s["legs"]) - void} legs{note} · '
            f'the model gave it {round(s["model_prob"] * 100)}%'
        )
        lines.extend(_leg_line(leg, names) for leg in s["legs"])
    lines.append(
        f'\n\U0001f4ca <a href="{SITE}/slips">The full slip record</a> · '
        "today's open slips are live for members. Never betting advice."
    )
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
    chat = CHANNEL
    extra_chats: list[str] = []
    if mode == "slips":
        if not PREMIUM_CHANNEL:
            logger.info("TELEGRAM_PREMIUM_CHANNEL not set — members slip drop skipped.")
            return
        slips = _todays_slips(db)
        chat = PREMIUM_CHANNEL
        if not slips:
            # Members paid for the drop — on a no-slip day, silence reads as neglect. Say
            # why there's nothing, once: skip if any slip was already built today (it was
            # dropped earlier) so a re-run can't double-post.
            today = datetime.now(UTC).date().isoformat()
            built = (
                db.table("daily_slips")
                .select("id", count="exact")
                .eq("slip_date", today)
                .execute()
                .count
            )
            if built:
                logger.info("Slips already built and dropped today — nothing more to post.")
                return
            text = (
                "\U0001f39f <b>No slip today.</b>\n\n"
                "Today's slate didn't offer enough calls above our confidence floor — "
                "we'd rather publish nothing than pad a slip with longshots to hit a number. "
                "The record stays honest; slips return when the fixtures do.\n\n"
                f'<a href="{SITE}/slips">The full record</a> · never betting advice.'
            )
            fixtures = [{"no_slip_note": True}]
        else:
            text = _slips_message(slips, _slip_names(db, slips), members=True)
            fixtures = slips
    elif mode == "slips_free":
        # Free-tier slips to the PUBLIC channel — the daily habit. The Banker stays members-only
        # pending; its settled result still lands publicly via slips_results.
        slips = _todays_slips(db, include_banker=False)
        if not slips:
            logger.info("No open free-tier slips — nothing to post publicly.")
            return
        text = _slips_message(slips, _slip_names(db, slips), members=False)
        fixtures = slips
    elif mode == "slips_results":
        slips = _settled_slips(db)
        if not slips:
            logger.info("No slips settled in the window — nothing to post.")
            return
        text = _slips_results_message(slips, _slip_names(db, slips))
        fixtures = slips
        # Receipts go to members too — they shouldn't need the public channel for their
        # own slips' outcomes.
        if PREMIUM_CHANNEL:
            extra_chats.append(PREMIUM_CHANNEL)
    elif mode == "kickoff":
        fixtures = _kickoff_fixtures(db)
        if not fixtures:
            logger.info("No kickoffs in the 2-3h window — nothing to post.")
            return
        text = _kickoff_message(fixtures)
    elif mode == "results":
        fixtures = _fresh_results(db)
        if not fixtures:
            logger.info("No newly-scored results in the window — nothing to post.")
            return
        text = _results_message(fixtures)
    else:
        fixtures = _todays_fixtures(db)
        if not fixtures:
            logger.info("No fixtures with predictions in the next 24h — nothing to post.")
            return
        text = _digest(fixtures)

    failed = []
    for target in [chat, *extra_chats]:
        resp = httpx.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={
                "chat_id": target,
                "text": text,
                "parse_mode": "HTML",
                "disable_web_page_preview": True,
            },
            timeout=30.0,
        )
        if resp.status_code != 200:
            failed.append(f"{target}: {resp.status_code} {resp.text[:120]}")
        else:
            logger.info("Posted %s with %d item(s) to %s", mode, len(fixtures), target)
    if failed:
        raise SystemExit(f"Telegram post failed: {'; '.join(failed)}")


if __name__ == "__main__":
    main()
