"""Scorer mapping from the /competitions/{id}/scorers payload."""

from __future__ import annotations

from pitchodds.ingest.mappers import scorer_to_row


def test_full_payload_maps_all_fields():
    scorer = {
        "player": {"id": 38101, "name": "Erling Haaland"},
        "team": {"id": 65, "name": "Manchester City FC"},
        "playedMatches": 30,
        "goals": 27,
        "assists": 5,
        "penalties": 7,
    }
    row = scorer_to_row(scorer, competition_id=2021, season_year=2025)
    assert row == {
        "competition_id": 2021,
        "season_year": 2025,
        "player_name": "Erling Haaland",
        "team_id": 65,
        "goals": 27,
        "assists": 5,
        "penalties": 7,
        "matches_played": 30,
    }


def test_sparse_payload_yields_nulls_not_crash():
    row = scorer_to_row({"goals": 3}, competition_id=2013, season_year=2026)
    assert row["player_name"] == "?"
    assert row["team_id"] is None
    assert row["goals"] == 3
    assert row["assists"] is None


def test_null_goals_becomes_zero():
    row = scorer_to_row({"player": {"name": "X"}, "goals": None}, 2021, 2025)
    assert row["goals"] == 0
