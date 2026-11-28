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
from pitchodds.ingest.mappers import ninety_minute_score
from pitchodds.inplay import estimate_minute, inplay_1x2
from pitchodds.live import final_state_rows, finished_match_rows

logger = logging.getLogger("pitchodds.live")

LIVE_STATUSES = {"IN_PLAY", "PAUSED"}


def _score(m: dict) -> tuple[int, int]:
    """Current score from a v4 match payload (fullTime holds the running score in-play)."""
    if m.get("status") == "FINISHED":
        # Final view shows the 90-minute score - the one every market settled on.
        h90, a90 = ninety_minute_score(m.get("score"))
        return int(h90 or 0), int(a90 or 0)
    ft = (m.get("score") or {}).get("fullTime") or {}
    ht = (m.get("score") or {}).get("halfTime") or {}
    home = ft.get("home") if ft.get("home") is not None else ht.get("home")
    away = ft.get("away") if ft.get("away") is not None else ht.get("away")
    return int(home or 0), int(away or 0)


def _sweep_stale(db, now: datetime) -> None:
    """Close any live_state row whose match the `matches` table already knows is FINISHED.

    Runs every tick, before the window check, so a final tick that never fired (GitHub cron
    skip) can't leave a match frozen "in play" in the live view. Cheap: live_state only ever
    holds the handful of matches recent ticks touched."""
    rows = (
        db.table("live_state")
        .select("match_id")
        .neq("status", "FINISHED")
        .limit(100)
        .execute()
        .data
    )
    if not rows:
        return
    finished = (
        db.table("matches")
        .select("id, home_goals, away_goals")
        .in_("id", [r["match_id"] for r in rows])
        .eq("status", "FINISHED")
        .execute()
        .data
    )
    updates = final_state_rows(finished, now.isoformat())
    if updates:
        upsert(db, "live_state", updates, on_conflict="match_id")
        logger.info(
            "Swept %d stale live_state row(s) to FINISHED: %s",
            len(updates),
            [u["match_id"] for u in updates],
        )


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    settings = Settings.from_env()
    db = make_client(settings)

    now = datetime.now(UTC)
    _sweep_stale(db, now)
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
    # Laggards: unfinished matches whose kickoff already left the live window. A match that
    # ends during a cron gap would otherwise escape forever (observed 2026-07-18: two 23:00
    # kickoffs finished at ~00:50 in a scheduler gap, still IN_PLAY at 03:40). Keep them on
    # the radar for 12h — the daily ingest covers anything older.
    laggards = (
        db.table("matches")
        .select("id, utc_date, status")
        .gte("utc_date", (now - timedelta(hours=12)).isoformat())
        .lt("utc_date", (now - timedelta(hours=3)).isoformat())
        .neq("status", "FINISHED")
        .lte("utc_date", now.isoformat())
        .limit(50)
        .execute()
        .data
    )
    if laggards:
        logger.info(
            "%d laggard match(es) past the live window still unresolved: %s",
            len(laggards),
            [m["id"] for m in laggards],
        )
        window = window + [m for m in laggards if m["id"] not in {w["id"] for w in window}]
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
        # UPDATE, not upsert: a partial upsert trips NOT NULL columns on the insert path
        # (23502 on season_year). The row always exists — patch it.
        for c in closed:
            db.table("matches").update(
                {k: c[k] for k in ("status", "home_goals", "away_goals", "winner")}
            ).eq("id", c["id"]).execute()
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
