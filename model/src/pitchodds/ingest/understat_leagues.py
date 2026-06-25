"""Understat league slug per football-data.org competition id (the top-5 Understat covers).

Understat seasons are labelled by their start year (e.g. 2024 = the 2024-2025 season). Competitions
absent here have no Understat xG and stay goal-only (the model falls back automatically).
"""

from __future__ import annotations

UNDERSTAT_LEAGUES: dict[int, str] = {
    2021: "EPL",  # Premier League
    2014: "La_liga",  # La Liga
    2002: "Bundesliga",  # Bundesliga
    2019: "Serie_A",  # Serie A (Italy)
    2015: "Ligue_1",  # Ligue 1
}


def season_start_year(*, year: int, month: int) -> int:
    """The start year of the most recent season that has kicked off (European Aug-May calendar)."""
    return year if month >= 8 else year - 1
