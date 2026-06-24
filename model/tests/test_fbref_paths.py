"""FBref path + season-label construction (cross-year vs single-year competitions)."""

from __future__ import annotations

from pitchodds.ingest.fbref_paths import match_log_path, recent_seasons


def test_cross_year_league_uses_hyphenated_labels_anchored_on_started_season():
    # June (month 6 < 8) -> the 2025-2026 season (started Aug 2025) is the most recent started one.
    assert recent_seasons(2021, 3, year=2026, month=6) == ["2023-2024", "2024-2025", "2025-2026"]
    # August (month 8) -> the new 2026-2027 season has started.
    assert recent_seasons(2021, 1, year=2026, month=8) == ["2026-2027"]


def test_single_year_competition_uses_calendar_year_labels():
    # Brazil (2013) runs on the calendar year regardless of month.
    assert recent_seasons(2013, 3, year=2026, month=6) == ["2024", "2025", "2026"]


def test_match_log_path_interpolates_season_and_slug():
    assert (
        match_log_path(9, "Premier-League", "2024-2025")
        == "/en/comps/9/2024-2025/schedule/2024-2025-Premier-League-Scores-and-Fixtures"
    )
    assert (
        match_log_path(24, "Serie-A", "2025")
        == "/en/comps/24/2025/schedule/2025-Serie-A-Scores-and-Fixtures"
    )
