"""Pure mappers: football-data.org v4 JSON objects -> Supabase table rows.

Kept free of I/O so they are unit-testable against captured API payloads. Column names
match the schema in supabase/migrations/0001_init_schema.sql.
"""

from __future__ import annotations

from typing import Any


def _year(iso_date: str | None) -> int | None:
    """Extract the 4-digit year from an ISO date/datetime string ('2024-08-16...')."""
    if not iso_date or len(iso_date) < 4 or not iso_date[:4].isdigit():
        return None
    return int(iso_date[:4])


def competition_to_row(comp: dict[str, Any]) -> dict[str, Any]:
    area = comp.get("area") or {}
    season = comp.get("currentSeason") or {}
    return {
        "id": comp["id"],
        "code": comp["code"],
        "name": comp["name"],
        "area": area.get("name"),
        "current_season_start_year": _year(season.get("startDate")),
        "emblem_url": comp.get("emblem"),
    }


def team_to_row(team: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": team["id"],
        "name": team["name"],
        "short_name": team.get("shortName"),
        "tla": team.get("tla"),
        "crest_url": team.get("crest"),
    }


def match_to_row(match: dict[str, Any], competition_id: int) -> dict[str, Any]:
    """Map a match. ``competition_id`` is threaded in because the per-competition matches
    endpoint omits it from each match object. Goals/winner are null until FINISHED."""
    season = match.get("season") or {}
    score = match.get("score") or {}
    full_time = score.get("fullTime") or {}
    home_team = match.get("homeTeam") or {}
    away_team = match.get("awayTeam") or {}
    return {
        "id": match["id"],
        "competition_id": competition_id,
        "season_year": _year(season.get("startDate")),
        "utc_date": match["utcDate"],
        "status": match["status"],
        "matchday": match.get("matchday"),
        "home_team_id": home_team.get("id"),
        "away_team_id": away_team.get("id"),
        "home_goals": full_time.get("home"),
        "away_goals": full_time.get("away"),
        "winner": score.get("winner"),
        # Tournament structure (null for league competitions); drives the bracket simulator.
        # 'group' is a SQL reserved word, so the column is group_name.
        "stage": match.get("stage"),
        "group_name": match.get("group"),
    }


def teams_from_matches(matches: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Extract distinct team rows from match payloads (each carries full home/away team
    objects). The per-competition ``/teams`` endpoint only lists the *current* season's
    squads, so historical backfilled matches reference promoted/relegated teams — and
    cup/national competitions a different set each edition — that would otherwise violate
    the ``matches`` foreign keys. Deduped by id; adds no extra API calls."""
    by_id: dict[int, dict[str, Any]] = {}
    for match in matches:
        for side in ("homeTeam", "awayTeam"):
            team = match.get(side) or {}
            team_id = team.get("id")
            if team_id is not None and team_id not in by_id:
                by_id[team_id] = team_to_row(team)
    return list(by_id.values())


def scorer_to_row(scorer: dict[str, Any], competition_id: int, season_year: int) -> dict[str, Any]:
    """Map one /competitions/{id}/scorers entry. Keyed on (competition, season, player
    name) — the free tier has no transfer-stable player id worth keying on."""
    player = scorer.get("player") or {}
    team = scorer.get("team") or {}
    return {
        "competition_id": competition_id,
        "season_year": season_year,
        "player_name": player.get("name") or "?",
        "team_id": team.get("id"),
        "goals": scorer.get("goals") or 0,
        "assists": scorer.get("assists"),
        "penalties": scorer.get("penalties"),
        "matches_played": scorer.get("playedMatches"),
    }
