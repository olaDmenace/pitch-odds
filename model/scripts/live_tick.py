"""Live match tick — current scores and in-play re-adjusted probabilities.

Run from model/:  uv run python scripts/live_tick.py   (every 10 min via live.yml)

Cheap by design: first a single Supabase query for matches near their kickoff window
(kickoff between 3h ago and 10min from now, not yet finished). If none, exit without
touching football-data at all — which is the normal case most of the day. Otherwise one
throttled /v4/matches?ids= request refreshes status + score, written to live_state (public)
and the conditioned model probabilities to live_probs (Pro-only via RLS).

The matches table stays owned by the full ingest with one deliberate exception: when a
watched match reaches FINISHED, this job writes the final status/score/winner immediately.
GitHub's best-effort cron can delay the hourly refresh by an hour or more (observed
2026-07-16: the midnight tick skipped entirely, leaving finished matches IN_PLAY), and this
job already holds the authoritative payload — closing the match here means scoring and slip
settlement can run on the very next step instead of waiting for a cron that may not come.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.ingest.client import FootballDataClient
from pitchodds.inplay import estimate_minute, inplay_1x2
from pitchodds.live import finished_match_rows

logger = logging.getLogger("pitchodds.live")

LIVE_STATUSES = {"IN_PLAY", "PAUSED"}


def _score(m: dict) -> tuple[int, int]:
    """Current score from a v4 match payload (fullTime holds the running score in-play)."""
    ft = (m.get("score") or {}).get("fullTime") or {}
    ht = (m.get("score") or {}).get("halfTime") or {}
    home = ft.get("home") if ft.get("home") is not None else ht.get("home")
    away = ft.get("away") if ft.get("away") is not None else ht.get("away")
    return int(home or 0), int(away or 0)


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    settings = Settings.from_env()
    db = make_client(settings)

    now = datetime.now(UTC)
    window = (
        db.table("matches")
        .select("id, utc_date, status")
        .gte("utc_date", (now - timedelta(hours=3)).isoformat())
        .lte("utc_date", (now + timedelta(minutes=10)).isoformat())
        .neq("status", "FINISHED")
        .limit(50)
        .execute()
        .data
    )
    if not window:
        logger.info("No matches in the live window — nothing to do.")
        return

    ids = sorted(m["id"] for m in window)
    with FootballDataClient(settings.football_data_api_key) as fd:
        payload = fd.get("/matches", params={"ids": ",".join(str(i) for i in ids)})
    live = payload.get("matches") or []
    if not live:
        logger.info("football-data returned no matches for ids=%s.", ids)
        return

    preds = (
        db.table("predictions")
        .select("match_id, created_at, lambda_home, lambda_away")
        .in_("match_id", ids)
        .order("created_at", desc=True)
        .limit(500)
        .execute()
        .data
    )
    latest: dict[int, dict] = {}
    for p in preds:
        latest.setdefault(p["match_id"], p)

    closed = finished_match_rows(live)
    states, probs = [], []
    for m in live:
        status = m["status"]
        home_goals, away_goals = _score(m)
        kickoff = datetime.fromisoformat(m["utcDate"].replace("Z", "+00:00"))
        elapsed = (now - kickoff).total_seconds() / 60.0
        minute = estimate_minute(elapsed, status) if status in LIVE_STATUSES else None
        states.append(
            {
                "match_id": m["id"],
                "status": status,
                "minute_est": minute,
                "home_goals": home_goals,
                "away_goals": away_goals,
                "updated_at": now.isoformat(),
            }
        )
        pred = latest.get(m["id"])
        if status in LIVE_STATUSES and pred:
            ph, pd, pa = inplay_1x2(
                pred["lambda_home"], pred["lambda_away"], minute or 0, home_goals, away_goals
            )
            probs.append(
                {
                    "match_id": m["id"],
                    "p_home": round(ph, 4),
                    "p_draw": round(pd, 4),
                    "p_away": round(pa, 4),
                    "updated_at": now.isoformat(),
                }
            )

    upsert(db, "live_state", states, on_conflict="match_id")
    upsert(db, "live_probs", probs, on_conflict="match_id")
    if closed:
        upsert(db, "matches", closed, on_conflict="id")
        logger.info("Closed %d finished match(es): %s", len(closed), [c["id"] for c in closed])
    n_live = sum(1 for s in states if s["status"] in LIVE_STATUSES)
    logger.info(
        "Updated %d matches (%d in play, %d with live probabilities).",
        len(states),
        n_live,
        len(probs),
    )


if __name__ == "__main__":
    main()
