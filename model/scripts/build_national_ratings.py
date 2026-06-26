"""Build the national-team strength file -> model/data/national_ratings.csv.

Run from model/:  uv run python scripts/build_national_ratings.py

International tournaments (World Cup, Euros) give the per-competition model almost no data — a
couple of group games per team — so it cannot tell that, say, France's squad is elite. We fix that
with an EXTERNAL strength prior. This script pulls World Football Elo ratings (a free, citable
measure) from Wikipedia and maps the rated teams to our football-data team ids for the tournament
competitions. The prediction pipeline reads the checked-in CSV (no live dependency); re-run this
before a tournament to refresh it.

Only teams Wikipedia tabulates get a rating; everyone else simply keeps the current behaviour
(shrink toward the average). We never invent a rating — unsourced teams are left out of the file.
"""

from __future__ import annotations

import csv
import re
from datetime import UTC, datetime
from pathlib import Path

import httpx

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.ingest.crosswalk import normalise
from pitchodds.ingest.understat_leagues import UNDERSTAT_LEAGUES  # noqa: F401  (kept for parity)

_OUT = Path(__file__).resolve().parents[1] / "data" / "national_ratings.csv"
_ELO_URL = "https://en.wikipedia.org/wiki/World_Football_Elo_Ratings"
_TOURNAMENT_COMPS = (2000, 2018)  # World Cup, Euros — the neutral-venue, data-starved comps

# football-data names <-> World Football Elo (Wikipedia) names that don't normalise equal.
_ALIAS = {
    "south korea": "korea republic",
    "united states": "usa",
    "ivory coast": "cote divoire",
    "china": "china pr",
    "iran": "ir iran",
    "czechia": "czech republic",
    "cape verde": "cape verde islands",
    "dr congo": "congo dr",
}


def _fetch_elo() -> dict[str, int]:
    ua = {"User-Agent": "pitchodds/1.0 (+research; contact via repo)"}
    html = httpx.get(_ELO_URL, headers=ua, timeout=30, follow_redirects=True).text
    out: dict[str, int] = {}
    for m in re.finditer(r'title="([^"]+?) national football team"', html):
        name = m.group(1)
        tail = html[m.end() : m.end() + 220]
        num = re.search(r">\s*(1[2-9]\d\d|2[01]\d\d)\b", tail)  # plausible Elo 1200-2199
        if num and name not in out:
            out[name] = int(num.group(1))
    return out


def main() -> None:
    elo = _fetch_elo()
    norm_elo = {normalise(k): v for k, v in elo.items()}

    db = make_client(Settings.from_env())
    ids: set[int] = set()
    for cid in _TOURNAMENT_COMPS:
        for r in (
            db.table("matches")
            .select("home_team_id, away_team_id")
            .eq("competition_id", cid)
            .execute()
            .data
        ):
            ids.add(r["home_team_id"])
            ids.add(r["away_team_id"])
    ids.discard(None)
    teams = {
        t["id"]: t["name"]
        for t in db.table("teams").select("id, name").in_("id", list(ids)).execute().data
    }

    as_of = datetime.now(UTC).date().isoformat()
    rows, missing = [], []
    for tid, name in sorted(teams.items(), key=lambda x: x[1]):
        key = normalise(name)
        rating = norm_elo.get(key) or norm_elo.get(_ALIAS.get(key, ""))
        if rating is None:
            missing.append(name)
            continue
        rows.append((tid, name, rating, "world_football_elo_wikipedia", as_of))

    _OUT.parent.mkdir(parents=True, exist_ok=True)
    with open(_OUT, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["football_data_id", "team_name", "elo", "source", "as_of"])
        w.writerows(rows)
    print(f"Wrote {len(rows)} rated teams to {_OUT} (Elo source had {len(elo)} teams).")
    print(f"Unrated tournament teams (keep average-shrink behaviour): {len(missing)}")
    if missing:
        print("  e.g.", ", ".join(missing[:15]))


if __name__ == "__main__":
    main()
