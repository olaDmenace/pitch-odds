"""Ingest FBref xG -> match_xg (idempotent on match_id).

Run from model/:  uv run python scripts/run_ingest_xg.py [--seasons N] [competition_id ...]

For each competition and season, scrape the FBref match-log, map squad names via the verified
crosswalk, join to our FINISHED matches by team-pair + date (+/-1 day), and upsert match_xg. Every
unmapped/unmatched FBref row is logged (count + a sample) so coverage gaps are visible.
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
from pitchodds.ingest.fbref import FbrefClient
from pitchodds.ingest.fbref_paths import FBREF_COMPS, match_log_path
from pitchodds.ingest.xg_join import OurMatch, join_xg

logger = logging.getLogger("pitchodds.ingest_xg")
_XREF = Path(__file__).resolve().parents[1] / "data" / "fbref_team_xref.csv"
_CACHE = Path(__file__).resolve().parents[1] / ".fbref_cache"


def _seasons(n: int) -> list[str]:
    now = datetime.now(UTC)
    start = now.year if now.month >= 8 else now.year - 1
    return [f"{y}-{y + 1}" for y in range(start - n + 1, start + 1)]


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
    comp_ids = [int(a) for a in args] or list(FBREF_COMPS)

    xref = load_crosswalk(_XREF)
    db = make_client(Settings.from_env())
    with FbrefClient(cache_dir=_CACHE) as fb:
        for cid in comp_ids:
            if cid not in FBREF_COMPS:
                continue
            fbref_comp_id, slug = FBREF_COMPS[cid]
            ours = _our_matches(db, cid)
            rows: list[dict] = []
            unmatched_total = 0
            for season in _seasons(n_seasons):
                fb_rows = fb.match_log(match_log_path(fbref_comp_id, slug, season))
                matched, unmatched = join_xg(fb_rows, ours, xref, competition_id=cid)
                rows.extend(matched)
                unmatched_total += len(unmatched)
                if unmatched:
                    sample = unmatched[0]["row"]
                    logger.warning(
                        "comp %d %s: %d unmatched (e.g. %s vs %s %s)",
                        cid,
                        season,
                        len(unmatched),
                        sample.home_team,
                        sample.away_team,
                        sample.date,
                    )
            n = upsert(db, "match_xg", rows, on_conflict="match_id")
            logger.info(
                "comp %d: upserted %d xG rows (%d unmatched across seasons)",
                cid,
                n,
                unmatched_total,
            )


if __name__ == "__main__":
    main()
