"""Auto-propose the Understat<->football-data team crosswalk -> model/data/xg_team_xref.csv.

Run from model/:  uv run python scripts/build_understat_crosswalk.py [competition_id ...]

Scrapes one recent season per league, collects distinct Understat titles, fuzzy-matches them to our
teams, and APPENDS proposals (with a score column) for one-time human verification. Re-running won't
duplicate an existing (competition_id, source_name). Understat is plain HTTP, so this runs here.
"""

from __future__ import annotations

import csv
import sys
from datetime import UTC, datetime
from pathlib import Path

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.ingest.crosswalk import propose_crosswalk
from pitchodds.ingest.understat import UnderstatClient
from pitchodds.ingest.understat_leagues import UNDERSTAT_LEAGUES, season_start_year

_XREF = Path(__file__).resolve().parents[1] / "data" / "xg_team_xref.csv"
_CACHE = Path(__file__).resolve().parents[1] / ".understat_cache"


def _competition_teams(db, competition_id: int) -> dict[int, str]:
    """{team_id: name} restricted to teams that actually play in this competition.

    Matching against *all* teams produces cross-competition mismaps (e.g. Serie A "Inter"
    fuzzed to a Brazilian club). The roster is exactly the team ids appearing in this
    competition's matches.
    """
    rows = (
        db.table("matches")
        .select("home_team_id, away_team_id")
        .eq("competition_id", competition_id)
        .execute()
        .data
    )
    ids = {r["home_team_id"] for r in rows} | {r["away_team_id"] for r in rows}
    ids.discard(None)
    if not ids:
        return {}
    teams = db.table("teams").select("id, name").in_("id", list(ids)).execute().data
    return {t["id"]: t["name"] for t in teams}


def main() -> None:
    db = make_client(Settings.from_env())
    arg_ids = [int(a) for a in sys.argv[1:]]
    comp_ids = arg_ids or list(UNDERSTAT_LEAGUES)

    existing: set[tuple[int, str]] = set()
    if _XREF.exists():
        with open(_XREF, newline="", encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                existing.add((int(row["competition_id"]), row["source_name"]))

    _XREF.parent.mkdir(parents=True, exist_ok=True)
    write_header = not _XREF.exists()
    now = datetime.now(UTC)
    year = season_start_year(year=now.year, month=now.month)
    with (
        UnderstatClient(cache_dir=_CACHE) as us,
        open(_XREF, "a", newline="", encoding="utf-8") as out,
    ):
        writer = csv.writer(out)
        if write_header:
            writer.writerow(
                ["football_data_id", "source_name", "competition_id", "our_name", "score"]
            )
        for cid in comp_ids:
            if cid not in UNDERSTAT_LEAGUES:
                continue
            teams = _competition_teams(db, cid)
            rows = us.league_season(UNDERSTAT_LEAGUES[cid], year)
            names = sorted({n for r in rows for n in (r.home_team, r.away_team)})
            for p in propose_crosswalk(names, teams, competition_id=cid):
                if (cid, p.fbref_name) in existing:
                    continue
                writer.writerow([p.football_data_id, p.fbref_name, cid, p.our_name, p.score])
            print(f"comp {cid} ({UNDERSTAT_LEAGUES[cid]}): proposed {len(names)} titles")


if __name__ == "__main__":
    main()
