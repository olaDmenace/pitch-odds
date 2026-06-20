"""Baselines the model must beat, and shared outcome helpers (HANDOVER.md §3, §7).

The gate: the Dixon-Coles model must beat both naive baselines on RPS across most
competitions. We don't expect to beat the market — only to clearly beat naive base rates.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from ..model.dixon_coles import MatchResult

# Constant "always predict a home win" 1X2 forecast.
ALWAYS_HOME_1X2: list[float] = [1.0, 0.0, 0.0]


def result_1x2_index(home_goals: int, away_goals: int) -> int:
    """0 = home win, 1 = draw, 2 = away win (the ordered 1X2 outcome index)."""
    if home_goals > away_goals:
        return 0
    if home_goals == away_goals:
        return 1
    return 2


def is_over_25(home_goals: int, away_goals: int) -> bool:
    return home_goals + away_goals >= 3


def is_btts(home_goals: int, away_goals: int) -> bool:
    return home_goals >= 1 and away_goals >= 1


@dataclass(frozen=True)
class BaseRates:
    """Long-run frequencies estimated from a training set; used as a constant forecast."""

    p_home: float
    p_draw: float
    p_away: float
    p_over_25: float
    p_btts_yes: float

    @property
    def forecast_1x2(self) -> list[float]:
        return [self.p_home, self.p_draw, self.p_away]

    @classmethod
    def from_matches(cls, matches: Sequence[MatchResult]) -> BaseRates:
        n = len(matches)
        if n == 0:
            raise ValueError("Cannot compute base rates from an empty match set")
        home = draw = away = over = btts = 0
        for m in matches:
            idx = result_1x2_index(m.home_goals, m.away_goals)
            home += idx == 0
            draw += idx == 1
            away += idx == 2
            over += is_over_25(m.home_goals, m.away_goals)
            btts += is_btts(m.home_goals, m.away_goals)
        return cls(
            p_home=home / n,
            p_draw=draw / n,
            p_away=away / n,
            p_over_25=over / n,
            p_btts_yes=btts / n,
        )
