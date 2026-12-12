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
from .mappers import (
    UNFINISHED,
    competition_to_row,
    drop_downgrades,
    match_to_row,
    team_to_row,
    teams_from_matches,
)

logger = logging.getLogger("pitchodds.ingest")


def load_competitions(fd: FootballDataClient, db: Client) -> list[dict[str, int]]:
    """Upsert the free 12 competitions. Returns ``[{id, current_season_start_year}, ...]``."""
    from ..db import upsert

    all_comps = fd.list_competitions()
    free = [c for c in all_comps if c.get("code") in FREE_COMPETITION_CODES]
    rows = [competition_to_row(c) for c in free]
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


def _stored_finished(db: Client, ids: list[int]) -> set[int]:
    """Which of ``ids`` are already stored as FINISHED with a score."""
    out: set[int] = set()
    for i in range(0, len(ids), 100):
        rows = (
            db.table("matches")
            .select("id")
            .in_("id", ids[i : i + 100])
            .eq("status", "FINISHED")
            .not_.is_("home_goals", "null")
            .execute()
            .data
        )
        out.update(r["id"] for r in rows)
    return out


def load_matches(fd: FootballDataClient, db: Client, competition_id: int, season_year: int) -> int:
    from ..db import upsert

    matches = fd.list_matches(competition_id, season_year)

    # Upsert teams referenced by these matches first, so the FK to teams always holds even
    # for historical squads the current-season /teams endpoint omits (see teams_from_matches).
    team_rows = teams_from_matches(matches)
    upsert(db, "teams", team_rows)

    rows = [match_to_row(m, competition_id) for m in matches]
    # A lagging feed must not erase a result the live tick already stored (see drop_downgrades).
    unfinished = [r["id"] for r in rows if r["status"] in UNFINISHED]
    if unfinished:
        kept = drop_downgrades(rows, _stored_finished(db, unfinished))
        if len(kept) != len(rows):
            logger.warning(
                "Competition %d season %d: feed still lists %d finished match(es) as unplayed; "
                "kept the stored results.",
                competition_id,
                season_year,
                len(rows) - len(kept),
            )
        rows = kept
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

    failed: list[int] = []
    for comp in competitions:
        competition_id = comp["id"]
        current_year = comp["current_season_start_year"]
        # Isolate each competition: a persistent error on one (e.g. its /teams endpoint 4xx/5xx-ing
        # past the retry budget) must not abort ingestion for every competition after it — that
        # would leave most of the site stale over a single upstream fault.
        try:
            load_teams(fd, db, competition_id)

            if current_year is None:
                logger.warning(
                    "Competition %d has no current season; skipping matches", competition_id
                )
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
        except FootballDataError as exc:
            failed.append(competition_id)
            logger.error("Competition %d ingest failed, moving on: %s", competition_id, exc)

    # Every competition failing means the API itself is down/misconfigured — that should still
    # fail the pipeline loudly rather than report a "successful" run that ingested nothing.
    if failed and len(failed) == len(competitions):
        raise FootballDataError(f"Ingest failed for all {len(failed)} competitions: {failed}")
