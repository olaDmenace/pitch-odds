"""Mappers turn captured football-data.org v4 payloads into schema rows."""

from __future__ import annotations

from pitchodds.ingest.mappers import (
    competition_to_row,
    match_to_row,
    team_to_row,
    teams_from_matches,
)

PL = {
    "id": 2021,
    "name": "Premier League",
    "code": "PL",
    "area": {"name": "England"},
    "currentSeason": {"startDate": "2024-08-16"},
    "emblem": "https://crests.football-data.org/PL.png",
}

ARSENAL = {
    "id": 57,
    "name": "Arsenal FC",
    "shortName": "Arsenal",
    "tla": "ARS",
    "crest": "https://crests.football-data.org/57.png",
}

FINISHED_MATCH = {
    "id": 1,
    "utcDate": "2024-08-16T19:00:00Z",
    "status": "FINISHED",
    "matchday": 1,
    "season": {"startDate": "2024-08-16"},
    "homeTeam": {"id": 57},
    "awayTeam": {"id": 65},
    "score": {"winner": "HOME_TEAM", "fullTime": {"home": 2, "away": 1}},
}

# Same match id, earlier ingested while still upcoming: goals/winner are null.
SCHEDULED_MATCH = {
    "id": 1,
    "utcDate": "2024-08-16T19:00:00Z",
    "status": "SCHEDULED",
    "matchday": 1,
    "season": {"startDate": "2024-08-16"},
    "homeTeam": {"id": 57},
    "awayTeam": {"id": 65},
    "score": {"winner": None, "fullTime": {"home": None, "away": None}},
}


def test_competition_to_row():
    assert competition_to_row(PL) == {
        "id": 2021,
        "code": "PL",
        "name": "Premier League",
        "area": "England",
        "current_season_start_year": 2024,
        "emblem_url": "https://crests.football-data.org/PL.png",
    }


def test_team_to_row():
    assert team_to_row(ARSENAL) == {
        "id": 57,
        "name": "Arsenal FC",
        "short_name": "Arsenal",
        "tla": "ARS",
        "crest_url": "https://crests.football-data.org/57.png",
    }


def test_match_to_row_finished():
    row = match_to_row(FINISHED_MATCH, competition_id=2021)
    assert row["id"] == 1
    assert row["competition_id"] == 2021
    assert row["season_year"] == 2024
    assert row["home_team_id"] == 57
    assert row["away_team_id"] == 65
    assert row["home_goals"] == 2
    assert row["away_goals"] == 1
    assert row["winner"] == "HOME_TEAM"
    # League matches carry no tournament structure.
    assert row["stage"] is None
    assert row["group_name"] is None


def test_match_to_row_captures_tournament_stage_and_group():
    m = {**FINISHED_MATCH, "stage": "GROUP_STAGE", "group": "GROUP_A"}
    row = match_to_row(m, competition_id=2000)
    assert row["stage"] == "GROUP_STAGE"
    assert row["group_name"] == "GROUP_A"  # football-data 'group' -> group_name column


def test_scheduled_then_finished_share_id_and_null_goals():
    # The upsert key is the id; a later FINISHED row overwrites these nulls in place.
    scheduled = match_to_row(SCHEDULED_MATCH, competition_id=2021)
    finished = match_to_row(FINISHED_MATCH, competition_id=2021)
    assert scheduled["id"] == finished["id"]
    assert scheduled["home_goals"] is None
    assert scheduled["away_goals"] is None
    assert scheduled["winner"] is None


def test_teams_from_matches_dedupes_and_covers_both_sides():
    # Two matches; team 57 appears in both. The /teams endpoint may omit historical team 99,
    # so we must recover it from the match payload to satisfy the FK.
    matches = [
        {
            "id": 10,
            "homeTeam": {"id": 57, "name": "Arsenal FC", "tla": "ARS"},
            "awayTeam": {"id": 65, "name": "Manchester City FC", "tla": "MCI"},
        },
        {
            "id": 11,
            "homeTeam": {"id": 99, "name": "Relegated FC", "tla": "REL"},
            "awayTeam": {"id": 57, "name": "Arsenal FC", "tla": "ARS"},
        },
    ]
    rows = teams_from_matches(matches)
    ids = sorted(r["id"] for r in rows)
    assert ids == [57, 65, 99]  # deduped (57 once), both sides covered
    assert all("name" in r for r in rows)


def test_teams_from_matches_skips_missing_team_ids():
    # Defensive: a malformed match with no team id must not crash or emit a null-id row.
    rows = teams_from_matches([{"id": 1, "homeTeam": {}, "awayTeam": None}])
    assert rows == []
