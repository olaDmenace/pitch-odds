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


# football-data v4: fullTime is the FINAL score. After extra time or a shoot-out it includes
# those goals; markets (and the model) only know 90 minutes. Regression for the wrong
# win/draw/loss results on cup ties.
class TestNinetyMinuteScore:
    def test_regular_match_uses_full_time(self):
        from pitchodds.ingest.mappers import ninety_minute_score

        score = {"duration": "REGULAR", "fullTime": {"home": 2, "away": 1}}
        assert ninety_minute_score(score) == (2, 1)

    def test_missing_duration_is_treated_as_regular(self):
        from pitchodds.ingest.mappers import ninety_minute_score

        assert ninety_minute_score({"fullTime": {"home": 0, "away": 3}}) == (0, 3)

    def test_shootout_settles_as_the_90_minute_draw(self):
        from pitchodds.ingest.mappers import ninety_minute_score

        score = {
            "winner": "HOME_TEAM",
            "duration": "PENALTY_SHOOTOUT",
            "fullTime": {"home": 5, "away": 4},
            "regularTime": {"home": 1, "away": 1},
            "extraTime": {"home": 0, "away": 0},
            "penalties": {"home": 4, "away": 3},
        }
        assert ninety_minute_score(score) == (1, 1)

    def test_extra_time_goal_does_not_count(self):
        from pitchodds.ingest.mappers import ninety_minute_score

        score = {
            "duration": "EXTRA_TIME",
            "fullTime": {"home": 2, "away": 1},
            "regularTime": {"home": 1, "away": 1},
            "extraTime": {"home": 1, "away": 0},
        }
        assert ninety_minute_score(score) == (1, 1)

    def test_backs_out_extra_periods_when_regular_time_is_absent(self):
        from pitchodds.ingest.mappers import ninety_minute_score

        score = {
            "duration": "PENALTY_SHOOTOUT",
            "fullTime": {"home": 6, "away": 5},
            "extraTime": {"home": 1, "away": 1},
            "penalties": {"home": 4, "away": 3},
        }
        assert ninety_minute_score(score) == (1, 1)

    def test_unfinished_match_stays_null(self):
        from pitchodds.ingest.mappers import ninety_minute_score

        assert ninety_minute_score({"fullTime": {"home": None, "away": None}}) == (None, None)
        assert ninety_minute_score(None) == (None, None)

    def test_match_row_stores_90_minute_goals_but_keeps_who_went_through(self):
        from pitchodds.ingest.mappers import match_to_row

        row = match_to_row(
            {
                "id": 1,
                "utcDate": "2026-07-05T19:00:00Z",
                "status": "FINISHED",
                "homeTeam": {"id": 10},
                "awayTeam": {"id": 20},
                "score": {
                    "winner": "AWAY_TEAM",
                    "duration": "PENALTY_SHOOTOUT",
                    "fullTime": {"home": 3, "away": 5},
                    "regularTime": {"home": 0, "away": 0},
                    "penalties": {"home": 3, "away": 5},
                },
            },
            competition_id=2000,
        )
        assert (row["home_goals"], row["away_goals"]) == (0, 0)
        assert row["winner"] == "AWAY_TEAM"


def test_drop_downgrades_keeps_a_stored_result() -> None:
    from pitchodds.ingest.mappers import drop_downgrades

    rows = [
        {"id": 1, "status": "TIMED"},  # stored as FINISHED: the feed is behind, leave it out
        {"id": 2, "status": "TIMED"},  # not played yet: goes through
        {"id": 3, "status": "FINISHED"},  # a result always goes through
        {"id": 4, "status": "POSTPONED"},  # a real change of fate goes through
    ]
    kept = drop_downgrades(rows, {1, 3, 4})
    assert [r["id"] for r in kept] == [2, 3, 4]
