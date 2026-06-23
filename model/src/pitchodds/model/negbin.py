"""Negative-Binomial scoreline model — an experiment arm for the goal-totals markets.

Replaces the Poisson goal marginals with Negative-Binomial ones to allow **overdispersion** (real
football has fatter total-goals tails than Poisson — more blowouts and more 0-0s than Poisson
predicts). Home and away are independent (this arm targets the tails, not correlation — that's the
bivariate-Poisson arm); a single global dispersion ``phi`` is shared.

Parameterisation: mean ``r``, dispersion ``phi`` (size), variance ``r + r^2/phi``. As ``phi -> inf``
it collapses to Poisson(r), so the arm strictly generalises Dixon-Coles' marginals. Means come from
the same strengths Dixon-Coles fits; ``phi`` is fit by a recency-weighted 1-D MLE over the
dispersion ``alpha = 1/phi``. All markets are still derived by summing the exact-score matrix. See
experiment spec: docs/superpowers/specs/2026-06-22-bivariate-poisson-totals-experiment.md.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from datetime import datetime
from typing import Any

import numpy as np
from scipy.optimize import minimize_scalar
from scipy.stats import nbinom, poisson

from .dixon_coles import (
    DEFAULT_MAX_GOALS,
    DEFAULT_XI,
    DixonColesModel,
    MatchResult,
    Prediction,
    derive_markets,
)

_POISSON_PHI = 1e9  # phi at/above this is treated as Poisson (no overdispersion)


def nb_pmf(k: Any, mean: Any, phi: float) -> Any:
    """Negative-Binomial pmf with the given mean and dispersion ``phi`` (Poisson as phi -> inf).
    Accepts scalar or array ``k``/``mean`` (broadcast)."""
    k = np.asarray(k, dtype=float)
    mean = np.asarray(mean, dtype=float)
    if phi >= _POISSON_PHI:
        return poisson.pmf(k, mean)
    p = phi / (phi + mean)
    return nbinom.pmf(k, phi, p)


def nb_score_matrix(
    lam: float, mu: float, phi: float, max_goals: int = DEFAULT_MAX_GOALS
) -> np.ndarray:
    """Normalised (K+1)x(K+1) matrix M[x, y] = P(home=x, away=y) with independent NB marginals."""
    goals = np.arange(max_goals + 1)
    matrix = np.outer(nb_pmf(goals, lam, phi), nb_pmf(goals, mu, phi))
    np.clip(matrix, 0.0, None, out=matrix)
    total = matrix.sum()
    return matrix / total if total > 0 else np.full_like(matrix, 1.0 / matrix.size)


class NegBinModel:
    """A fitted negative-binomial model for one competition (satisfies ScorelineModel)."""

    def __init__(
        self,
        team_ids: Sequence[int],
        attack: dict[int, float],
        defense: dict[int, float],
        home_adv: float,
        phi: float,
        xi: float,
        max_goals: int = DEFAULT_MAX_GOALS,
    ) -> None:
        self.team_ids = list(team_ids)
        self.attack = attack
        self.defense = defense
        self.home_adv = home_adv
        self.phi = phi
        self.xi = xi
        self.max_goals = max_goals

    @classmethod
    def fit(
        cls,
        matches: Iterable[MatchResult],
        *,
        ref_date: datetime,
        xi: float = DEFAULT_XI,
        max_goals: int = DEFAULT_MAX_GOALS,
        l2: float = 0.0,
    ) -> NegBinModel:
        """Reuse Dixon-Coles for the team strengths, then fit one global dispersion by a
        recency-weighted 1-D MLE over alpha = 1/phi (alpha = 0 is Poisson)."""
        matches = list(matches)
        dc = DixonColesModel.fit(matches, ref_date=ref_date, xi=xi, max_goals=max_goals, l2=l2)

        pairs = np.array([dc.lambdas(m.home_team_id, m.away_team_id) for m in matches])
        lam, mu = pairs[:, 0], pairs[:, 1]
        xg = np.array([m.home_goals for m in matches], dtype=float)
        yg = np.array([m.away_goals for m in matches], dtype=float)
        age = np.array([(ref_date - m.utc_date).total_seconds() / 86400.0 for m in matches])
        weights = np.exp(-xi * age)

        def neg_ll(alpha: float) -> float:
            phi = _POISSON_PHI if alpha <= 1e-9 else 1.0 / alpha
            ll = np.log(np.clip(nb_pmf(xg, lam, phi), 1e-300, None)) + np.log(
                np.clip(nb_pmf(yg, mu, phi), 1e-300, None)
            )
            return -float((weights * ll).sum())

        res = minimize_scalar(neg_ll, bounds=(0.0, 5.0), method="bounded")
        alpha = float(res.x)
        phi = _POISSON_PHI if alpha <= 1e-9 else 1.0 / alpha

        return cls(
            team_ids=dc.team_ids,
            attack=dc.attack,
            defense=dc.defense,
            home_adv=dc.home_adv,
            phi=phi,
            xi=xi,
            max_goals=max_goals,
        )

    def knows_team(self, team_id: int) -> bool:
        return team_id in self.attack

    def lambdas(self, home_team_id: int, away_team_id: int) -> tuple[float, float]:
        lam = np.exp(self.attack[home_team_id] + self.defense[away_team_id] + self.home_adv)
        mu = np.exp(self.attack[away_team_id] + self.defense[home_team_id])
        return float(lam), float(mu)

    def predict(self, home_team_id: int, away_team_id: int) -> Prediction:
        lam, mu = self.lambdas(home_team_id, away_team_id)
        matrix = nb_score_matrix(lam, mu, self.phi, self.max_goals)
        return Prediction(
            home_team_id=home_team_id,
            away_team_id=away_team_id,
            lambda_home=lam,
            lambda_away=mu,
            score_matrix=matrix,
            markets=derive_markets(matrix),
        )

    def to_params(self) -> dict[str, Any]:
        return {
            "attack": {str(tid): v for tid, v in self.attack.items()},
            "defense": {str(tid): v for tid, v in self.defense.items()},
            "home_adv": self.home_adv,
            "phi": self.phi,
            "xi": self.xi,
            "max_goals": self.max_goals,
        }
