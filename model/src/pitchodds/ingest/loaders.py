"""Idempotent loaders: fetch from football-data.org, map, upsert into Supabase.

Order is FK-safe: competitions -> teams -> matches. Every write is an upsert keyed on the
football-data id, so re-running ingestion never duplicates and finished results overwrite
the nulls left on a previously-scheduled match (HANDOVER.md §5, §11). Per-season fetch
errors (the free tier hides older history) are logged and skipped, not fatal.
"""

from __future__ import annotations

import logging

from supabase import Client

from ..competitions import FREE_COMPETITION_CODES
from .client import FootballDataClient, FootballDataError
from .mappers import competition_to_row, match_to_row, team_to_row, teams_from_matches

logger = logging.getLogger("pitchodds.ingest")


def load_competitions(fd: FootballDataClient, db: Client) -> list[dict[str, int]]:
    """Upsert the free 12 competitions. Returns ``[{id, current_season_start_year}, ...]``."""
    from ..db import upsert

    all_comps = fd.list_competitions()
    free = [c for c in all_comps if c.get("code") in FREE_COMPETITION_CODES]
    rows = [competition_to_row(c) for c in free]
    try:
        upsert(db, "competitions", rows)
    except Exception as exc:  # noqa: BLE001 - narrow check below, re-raise anything else
        if "emblem_url" not in str(exc):
            raise
        # The emblem_url migration (0008) hasn't been applied yet — upsert without it so the
        # pipeline keeps working; emblems populate on the next run once the column exists.
        logger.warning("competitions.emblem_url column missing; upserting without it (apply 0008)")
        for r in rows:
            r.pop("emblem_url", None)
        upsert(db, "competitions", rows)
    logger.info("Upserted %d competitions", len(rows))
    return [
        {"id": r["id"], "current_season_start_year": r["current_season_start_year"]} for r in rows
    ]


def load_teams(fd: FootballDataClient, db: Client, competition_id: int) -> int:
    from ..db import upsert

    teams = fd.list_teams(competition_id)
    rows = [team_to_row(t) for t in teams]
    n = upsert(db, "teams", rows)
    logger.info("Competition %d: upserted %d teams", competition_id, n)
    return n


def load_matches(fd: FootballDataClient, db: Client, competition_id: int, season_year: int) -> int:
    from ..db import upsert

    matches = fd.list_matches(competition_id, season_year)

    # Upsert teams referenced by these matches first, so the FK to teams always holds even
    # for historical squads the current-season /teams endpoint omits (see teams_from_matches).
    team_rows = teams_from_matches(matches)
    upsert(db, "teams", team_rows)

    rows = [match_to_row(m, competition_id) for m in matches]
    n = upsert(db, "matches", rows)
    logger.info(
        "Competition %d season %d: upserted %d teams (from matches), %d matches",
        competition_id,
        season_year,
        len(team_rows),
        n,
    )
    return n


def ingest_all(fd: FootballDataClient, db: Client, *, seasons_back: int = 3) -> None:
    """Full Phase-0 ingest: competitions, then teams + ``seasons_back`` seasons of matches
    (current season inclusive) per competition. Backfill aims for >=1 finished season; 2-3
    preferred where the free tier exposes it."""
    competitions = load_competitions(fd, db)

    for comp in competitions:
        competition_id = comp["id"]
        current_year = comp["current_season_start_year"]
        load_teams(fd, db, competition_id)

        if current_year is None:
            logger.warning("Competition %d has no current season; skipping matches", competition_id)
            continue

        for season_year in range(current_year - (seasons_back - 1), current_year + 1):
            try:
                load_matches(fd, db, competition_id, season_year)
            except FootballDataError as exc:
                logger.warning(
                    "Competition %d season %d unavailable, skipping: %s",
                    competition_id,
                    season_year,
                    exc,
                )
