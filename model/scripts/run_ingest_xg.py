"""Ingest Understat xG -> match_xg (idempotent on match_id).

Run from model/:  uv run python scripts/run_ingest_xg.py [--seasons N] [competition_id ...]

For each Understat-covered league and season, fetch the league page, map titles via the verified
crosswalk, join to our FINISHED matches by team-pair + date (+/-1 day), and upsert match_xg
(source='understat'). Every unmapped/unmatched row is logged. Plain HTTP -> runs unattended in CI.
"""

from __future__ import annotations

import logging
import sys
from datetime import UTC, datetime
from pathlib import Path

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.ingest.crosswalk import load_crosswalk
from pitchodds.ingest.understat import UnderstatClient
from pitchodds.ingest.understat_leagues import UNDERSTAT_LEAGUES, season_start_year
from pitchodds.ingest.xg_join import OurMatch, join_xg

logger = logging.getLogger("pitchodds.ingest_xg")
_XREF = Path(__file__).resolve().parents[1] / "data" / "xg_team_xref.csv"
_CACHE = Path(__file__).resolve().parents[1] / ".understat_cache"


def _our_matches(db: Client, competition_id: int) -> list[OurMatch]:
    rows = (
        db.table("matches")
        .select("id, competition_id, home_team_id, away_team_id, utc_date, status")
        .eq("competition_id", competition_id)
        .eq("status", "FINISHED")
        .execute()
        .data
    )
    return [
        OurMatch(
            r["id"], r["competition_id"], r["home_team_id"], r["away_team_id"], r["utc_date"][:10]
        )
        for r in rows
        if r["home_team_id"] and r["away_team_id"]
    ]


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    args = sys.argv[1:]
    n_seasons = 3
    if "--seasons" in args:
        i = args.index("--seasons")
        n_seasons = int(args[i + 1])
        args = args[:i] + args[i + 2 :]
    comp_ids = [int(a) for a in args] or list(UNDERSTAT_LEAGUES)

    xref = load_crosswalk(_XREF)
    db = make_client(Settings.from_env())
    now = datetime.now(UTC)
    latest = season_start_year(year=now.year, month=now.month)
    with UnderstatClient(cache_dir=_CACHE) as us:
        for cid in comp_ids:
            if cid not in UNDERSTAT_LEAGUES:
                continue
            league = UNDERSTAT_LEAGUES[cid]
            ours = _our_matches(db, cid)
            rows: list[dict] = []
            unmatched_total = 0
            for year in range(latest - n_seasons + 1, latest + 1):
                xg_rows = us.league_season(league, year)
                matched, unmatched = join_xg(xg_rows, ours, xref, competition_id=cid)
                rows.extend(matched)
                unmatched_total += len(unmatched)
                if unmatched:
                    s = unmatched[0]["row"]
                    logger.warning(
                        "comp %d %d: %d unmatched (e.g. %s vs %s %s)",
                        cid,
                        year,
                        len(unmatched),
                        s.home_team,
                        s.away_team,
                        s.date,
                    )
            # Name the source on every row: an upsert that omits it would leave a stand-in
            # source's label (run_ingest_fd_xg.py) on a row whose values are now Understat's.
            rows = [{**r, "source": "understat"} for r in rows]
            n = upsert(db, "match_xg", rows, on_conflict="match_id")
            logger.info(
                "comp %d (%s): upserted %d xG rows (%d unmatched)", cid, league, n, unmatched_total
            )


if __name__ == "__main__":
    main()
