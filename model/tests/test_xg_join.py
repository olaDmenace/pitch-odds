"""Joining FBref rows to our matches via the crosswalk + team-pair + date (+/-1 day)."""

from __future__ import annotations

from pitchodds.ingest.fbref import MatchLogRow
from pitchodds.ingest.xg_join import OurMatch, join_xg

XREF = {(2021, "Manchester City"): 65, (2021, "Chelsea"): 61, (2021, "Arsenal FC"): 57}
OURS = [
    OurMatch(id=1001, competition_id=2021, home_team_id=65, away_team_id=61, date="2024-08-17"),
    OurMatch(id=1002, competition_id=2021, home_team_id=57, away_team_id=61, date="2024-08-19"),
]


def test_join_matches_on_team_pair_and_exact_date():
    rows = [MatchLogRow("2024-08-17", "Manchester City", "Chelsea", 2.3, 0.7)]
    matched, unmatched = join_xg(rows, OURS, XREF, competition_id=2021)
    assert matched == [{"match_id": 1001, "xg_home": 2.3, "xg_away": 0.7}]
    assert unmatched == []


def test_join_tolerates_one_day_off():
    rows = [MatchLogRow("2024-08-18", "Arsenal FC", "Chelsea", 1.1, 1.4)]  # ours is 08-19
    matched, unmatched = join_xg(rows, OURS, XREF, competition_id=2021)
    assert matched == [{"match_id": 1002, "xg_home": 1.1, "xg_away": 1.4}]


def test_unmapped_or_unmatched_rows_are_reported_not_dropped_silently():
    rows = [
        MatchLogRow("2024-08-17", "Unknown Team", "Chelsea", 1.0, 1.0),  # not in xref
        MatchLogRow("2030-01-01", "Manchester City", "Chelsea", 1.0, 1.0),  # no date match
    ]
    matched, unmatched = join_xg(rows, OURS, XREF, competition_id=2021)
    assert matched == []
    assert len(unmatched) == 2
