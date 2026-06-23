"""The minimal interface the walk-forward harness needs from a scoreline model, so any candidate
(Dixon-Coles, bivariate-Poisson, negative-binomial) can be evaluated through the same leak-free
backtest. Every candidate still derives all markets by summing an exact-score matrix."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import datetime
from typing import Protocol

from .dixon_coles import DEFAULT_MAX_GOALS, DEFAULT_XI, MatchResult, Prediction


class ScorelineModel(Protocol):
    def knows_team(self, team_id: int) -> bool: ...
    def predict(self, home_team_id: int, away_team_id: int) -> Prediction: ...


class ScorelineFitter(Protocol):
    def __call__(
        self,
        matches: Iterable[MatchResult],
        *,
        ref_date: datetime,
        xi: float = DEFAULT_XI,
        max_goals: int = DEFAULT_MAX_GOALS,
    ) -> ScorelineModel: ...
