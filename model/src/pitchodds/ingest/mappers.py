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


def ninety_minute_score(score: dict[str, Any] | None) -> tuple[int | None, int | None]:
    """The score after 90 minutes (plus stoppage) - the only score 1X2, Over/Under and BTTS
    markets settle on, and the only one the Poisson model describes.

    football-data.org v4 ``score.fullTime`` is the FINAL score: when ``duration`` is
    EXTRA_TIME or PENALTY_SHOOTOUT it includes extra-time goals and shoot-out penalties. Stored
    as-is, a 1-1 cup tie won 4-3 on penalties became "5-4, home win, over 2.5" - wrong result
    on the site, a wrongly settled slip, and a poisoned training row. In those matches the
    90-minute score is ``regularTime``; if a payload lacks it, back the extra periods out.
    """
    score = score or {}
    full = score.get("fullTime") or {}
    home, away = full.get("home"), full.get("away")
    if score.get("duration") in (None, "REGULAR"):
        return home, away
    regular = score.get("regularTime") or {}
    if regular.get("home") is not None and regular.get("away") is not None:
        return regular["home"], regular["away"]
    if home is None or away is None:
        return home, away
    for period in ("extraTime", "penalties"):
        extra = score.get(period) or {}
        home -= extra.get("home") or 0
        away -= extra.get("away") or 0
    return max(home, 0), max(away, 0)


def match_to_row(match: dict[str, Any], competition_id: int) -> dict[str, Any]:
    """Map a match. ``competition_id`` is threaded in because the per-competition matches
    endpoint omits it from each match object. Goals/winner are null until FINISHED."""
    season = match.get("season") or {}
    score = match.get("score") or {}
    home_goals, away_goals = ninety_minute_score(score)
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
        # 90-minute score (see ninety_minute_score). ``winner`` stays the API value: in a cup
        # tie it names who went through, which the bracket needs and the markets do not.
        "home_goals": home_goals,
        "away_goals": away_goals,
        "winner": score.get("winner"),
        # Tournament structure (null for league competitions); drives the bracket simulator.
        # 'group' is a SQL reserved word, so the column is group_name.
        "stage": match.get("stage"),
        "group_name": match.get("group"),
    }


# Statuses a match has before its result exists. The per-competition endpoint can lag far behind
# the live one: on 2026-12-12 it still listed five of the previous evening's matches as TIMED
# twenty hours after the live tick had closed them, and the upsert wrote those nulls over the
# final scores (results page, form and the model's training rows all lost the matches).
UNFINISHED = frozenset({"SCHEDULED", "TIMED", "IN_PLAY", "PAUSED"})


def drop_downgrades(rows: list[dict[str, Any]], finished_ids: set[int]) -> list[dict[str, Any]]:
    """Leave out rows that would turn a stored FINISHED match back into an unfinished one.

    ``finished_ids``: ids already stored as FINISHED with a score. A result never un-happens,
    so a feed that has not caught up must not erase it. A real change of fate (POSTPONED,
    CANCELLED, AWARDED, SUSPENDED) is not an UNFINISHED status and still goes through.
    """
    return [r for r in rows if not (r["id"] in finished_ids and r["status"] in UNFINISHED)]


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
