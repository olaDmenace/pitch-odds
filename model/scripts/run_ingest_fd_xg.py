"""Fill gaps in match_xg from football-data.co.uk's season files (idempotent on match_id).

Run from model/:  uv run python scripts/run_ingest_fd_xg.py

Understat is the first-choice xG source, but it covers five leagues and has been down since
early November 2026. From 2026-27 the football-data.co.uk season CSVs (the files we already
read for historical odds) carry xG per match for eight leagues. This job reads the current
season's file for each and writes xG for finished matches that have none.

It never overwrites another source's row: a match Understat has already covered is left alone,
and Understat's own ingest replaces a row written here when it catches up (it upserts on
match_id). Rows written here carry source='football-data.co.uk', so they can always be told
apart. The file is fetched fresh on every run (no cache), since it grows through the season.

Evidence for using this source: docs/MODEL-CHANGELOG.md, 2026-12-06.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime

from ingest_odds_history import _roster

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.eval.runner import fetch_finished
from pitchodds.ingest.oddshistory import (
    CSV_DIVISIONS,
    MIN_MATCH_RATE,
    crosswalk_xg,
    fetch_season_csv,
    season_code,
)
from pitchodds.ingest.understat_leagues import season_start_year

logger = logging.getLogger("pitchodds.ingest_fd_xg")
SOURCE = "football-data.co.uk"


def _other_sources(db, match_ids: list[int]) -> set[int]:
    """Matches that already have xG from a different source."""
    out: set[int] = set()
    for i in range(0, len(match_ids), 200):
        rows = (
            db.table("match_xg")
            .select("match_id, source")
            .in_("match_id", match_ids[i : i + 200])
            .execute()
            .data
        )
        out |= {r["match_id"] for r in rows if r["source"] != SOURCE}
    return out


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    db = make_client(Settings.from_env())
    now = datetime.now(UTC)
    year = season_start_year(year=now.year, month=now.month)
    total = 0
    for cid, division in sorted(CSV_DIVISIONS.items()):
        matches = [m for m in fetch_finished(db, cid) if m["season_year"] == year]
        if not matches:
            continue
        text = fetch_season_csv(division, season_code(year))  # no cache: the file grows
        if text is None:
            logger.warning("comp %d: no %s season file for %d", cid, division, year)
            continue
        found, resolved, n = crosswalk_xg(text, matches, _roster(db, matches))
        if n and resolved / n < MIN_MATCH_RATE:
            logger.error(
                "comp %d: only %.0f%% of file rows joined - skipped (fix aliases)",
                cid,
                100 * resolved / n,
            )
            continue
        taken = _other_sources(db, [x.match_id for x in found])
        rows = [
            {
                "match_id": x.match_id,
                "xg_home": x.xg_home,
                "xg_away": x.xg_away,
                "source": SOURCE,
                "fetched_at": now.isoformat(),
            }
            for x in found
            if x.match_id not in taken
        ]
        total += upsert(db, "match_xg", rows, on_conflict="match_id")
        logger.info(
            "comp %d (%s): %d xG rows written, %d left to another source, %d/%d file rows joined",
            cid,
            division,
            len(rows),
            len(taken),
            resolved,
            n,
        )
    logger.info("Done: %d xG rows", total)


if __name__ == "__main__":
    main()
