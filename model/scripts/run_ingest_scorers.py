"""Top scorers ingest: football-data.org /competitions/{id}/scorers -> Supabase.

Run from model/:  uv run python scripts/run_ingest_scorers.py   (daily via pipeline.yml)

One throttled call per adopted competition (12 total), upserted on
(competition_id, season_year, player_name). Best-effort per competition — a 4xx on one
(e.g. a tournament between editions) must not block the rest.
"""

from __future__ import annotations

import logging

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.ingest.client import FootballDataClient, FootballDataError
from pitchodds.ingest.mappers import scorer_to_row

logger = logging.getLogger("pitchodds.scorers")


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    settings = Settings.from_env()
    db = make_client(settings)

    comps = (
        db.table("competitions")
        .select("id, name, current_season_start_year")
        .limit(50)
        .execute()
        .data
    )
    total = 0
    with FootballDataClient(settings.football_data_api_key) as fd:
        for comp in comps:
            season_year = comp.get("current_season_start_year")
            if season_year is None:
                continue
            rows: list[dict] = []
            year = season_year
            # Off-season leagues return an empty current-season list (observed July 2026:
            # every European league 0 before the August restart) — fall back to the season
            # just finished so the page always has real content.
            for season_param in (None, season_year - 1):
                params: dict = {"limit": 10}
                if season_param is not None:
                    params["season"] = season_param
                try:
                    payload = fd.get(f"/competitions/{comp['id']}/scorers", params=params)
                except FootballDataError as exc:
                    logger.warning("Scorers for %s unavailable: %s", comp["name"], exc)
                    break
                season = payload.get("season") or {}
                start = season.get("startDate") or ""
                year = int(start[:4]) if start[:4].isdigit() else (season_param or season_year)
                rows = [scorer_to_row(s, comp["id"], year) for s in payload.get("scorers") or []]
                if rows:
                    break
            if rows:
                key = "competition_id,season_year,player_name"
                upsert(db, "top_scorers", rows, on_conflict=key)
                total += len(rows)
            logger.info("%s: %d scorers (season %d)", comp["name"], len(rows), year)
    logger.info("Upserted %d scorer rows.", total)


if __name__ == "__main__":
    main()
