"""Persist football-data.co.uk historical odds into the odds table.

Run from model/:  uv run python scripts/ingest_odds_history.py

Idempotent: upserts on (match_id, bookmaker, market, source, captured_at) with captured_at set
to kickoff (the CSVs collect odds 1-2 days pre-kickoff; kickoff is the stable, honest anchor for
"the pre-match price"). Re-running never duplicates. Requires migration 0012.

The experiment (experiment_market.py) reads CSVs directly and does NOT need this — this job is
for durability and the future odds display: one queryable home for historical + live snapshots.
"""

from __future__ import annotations

import logging
import time
from collections import defaultdict
from pathlib import Path

import httpx

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.eval.runner import fetch_finished
from pitchodds.ingest.oddshistory import (
    CSV_DIVISIONS,
    MIN_MATCH_RATE,
    crosswalk_season,
    fetch_season_csv,
    season_code,
)

logger = logging.getLogger("pitchodds.ingest_odds_history")
_CACHE = Path(__file__).resolve().parents[1] / "data" / "odds_cache"


def _roster(db, rows: list[dict]) -> dict[int, list[str]]:
    ids = sorted({m["home_team_id"] for m in rows} | {m["away_team_id"] for m in rows})
    out: dict[int, list[str]] = {}
    for i in range(0, len(ids), 200):
        for t in (
            db.table("teams")
            .select("id, name, short_name, tla")
            .in_("id", ids[i : i + 200])
            .execute()
            .data
        ):
            out[t["id"]] = [t["name"], t["short_name"], t["tla"]]
    return out


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    db = make_client(Settings.from_env())
    try:
        db.table("odds").select("id").limit(1).execute()
    except Exception:
        raise SystemExit(
            "odds table missing — apply supabase/migrations/0012_odds.sql first."
        ) from None

    total = 0
    for cid, division in sorted(CSV_DIVISIONS.items()):
        rows = fetch_finished(db, cid)
        if not rows:
            continue
        roster = _roster(db, rows)
        by_season: dict[int, list[dict]] = defaultdict(list)
        for m in rows:
            by_season[m["season_year"]].append(m)
        for year in sorted(by_season):
            text = fetch_season_csv(division, season_code(year), cache_dir=_CACHE)
            if text is None:
                continue
            odds, resolved, n = crosswalk_season(text, by_season[year], roster)
            rate = resolved / n if n else 0.0
            if rate < MIN_MATCH_RATE:
                logger.error(
                    "comp %d season %d: only %.0f%% of rows joined — skipped (fix aliases)",
                    cid,
                    year,
                    rate * 100,
                )
                continue
            payload = [
                {
                    "match_id": r.match_id,
                    "bookmaker": r.bookmaker,
                    "market": market,
                    "source": "football-data.co.uk",
                    "captured_at": r.kickoff.isoformat(),
                    **vals,
                }
                for r in odds
                for market, vals in (
                    ("1x2", {"home": r.h, "draw": r.d, "away": r.a}),
                    ("ou25", {"over": r.over, "under": r.under}),
                )
                if any(v for v in vals.values())
            ]
            # Idempotent upserts are safe to retry; smaller batches + bounded retries ride out
            # the stream resets a flaky uplink throws at large payloads.
            for i in range(0, len(payload), 200):
                batch = payload[i : i + 200]
                for attempt in range(4):
                    try:
                        upsert(
                            db,
                            "odds",
                            batch,
                            on_conflict="match_id,bookmaker,market,source,captured_at",
                        )
                        break
                    except httpx.TransportError as exc:
                        if attempt == 3:
                            raise
                        logger.warning("odds upsert retry after %r", exc)
                        time.sleep(float(2**attempt))
            total += len(payload)
            logger.info("comp %d season %d: %d odds rows upserted", cid, year, len(payload))
    logger.info("Done: %d odds rows total", total)


if __name__ == "__main__":
    main()
