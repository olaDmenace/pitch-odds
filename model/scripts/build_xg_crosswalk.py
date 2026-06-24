"""Auto-propose the FBref<->football-data team crosswalk -> model/data/fbref_team_xref.csv.

Run from model/:  uv run python scripts/build_xg_crosswalk.py [competition_id ...]

For each competition, scrape one recent season's match-log, collect the distinct FBref squad names,
fuzzy-match them to our ``teams`` rows, and APPEND proposals to the CSV with a ``score`` column. A
human then reviews low-score rows and fixes any wrong ``football_data_id`` -- the committed CSV is
the source of truth. Re-running won't duplicate an existing (competition_id, fbref_name).
"""

from __future__ import annotations

import csv
import sys
from datetime import UTC, datetime
from pathlib import Path

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.ingest.crosswalk import propose_crosswalk
from pitchodds.ingest.fbref import FbrefClient
from pitchodds.ingest.fbref_paths import FBREF_COMPS, match_log_path

_XREF = Path(__file__).resolve().parents[1] / "data" / "fbref_team_xref.csv"
_CACHE = Path(__file__).resolve().parents[1] / ".fbref_cache"


def _recent_season_label() -> str:
    now = datetime.now(UTC)
    start = now.year if now.month >= 8 else now.year - 1
    return f"{start}-{start + 1}"


def main() -> None:
    db = make_client(Settings.from_env())
    arg_ids = [int(a) for a in sys.argv[1:]]
    comp_ids = arg_ids or list(FBREF_COMPS)

    existing: set[tuple[int, str]] = set()
    if _XREF.exists():
        with open(_XREF, newline="", encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                existing.add((int(row["competition_id"]), row["fbref_name"]))

    _XREF.parent.mkdir(parents=True, exist_ok=True)
    write_header = not _XREF.exists()
    with (
        FbrefClient(cache_dir=_CACHE) as fb,
        open(_XREF, "a", newline="", encoding="utf-8") as out,
    ):
        writer = csv.writer(out)
        if write_header:
            writer.writerow(
                ["football_data_id", "fbref_name", "competition_id", "our_name", "score"]
            )
        for cid in comp_ids:
            if cid not in FBREF_COMPS:
                continue
            teams = {
                t["id"]: t["name"] for t in db.table("teams").select("id, name").execute().data
            }
            fbref_comp_id, slug = FBREF_COMPS[cid]
            rows = fb.match_log(match_log_path(fbref_comp_id, slug, _recent_season_label()))
            names = sorted({n for r in rows for n in (r.home_team, r.away_team)})
            for p in propose_crosswalk(names, teams, competition_id=cid):
                if (cid, p.fbref_name) in existing:
                    continue
                writer.writerow([p.football_data_id, p.fbref_name, cid, p.our_name, p.score])
            print(f"comp {cid}: proposed {len(names)} squad names")


if __name__ == "__main__":
    main()
