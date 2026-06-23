"""Bivariate-Poisson scoreline model — an experiment arm for the goal-totals markets.

Home and away goals share a common component, inducing positive correlation that independent
Poisson (Dixon-Coles) cannot express:

    home = W1 + W3,  away = W2 + W3,  with W1,W2,W3 independent Poisson.

We use the **mean-preserving** parameterisation: given the per-match marginal means (lam, mu) from
the same strength model Dixon-Coles fits, the shared rate is lam3 and the private rates are
lam1 = lam - lam3, lam2 = mu - lam3. So the marginals stay Poisson(lam), Poisson(mu) — adding
correlation does NOT move the scoring rates that 1X2 and the totals base depend on — while
Cov(home, away) = lam3 >= 0. All markets are still derived by summing the exact-score matrix.

Fitting reuses Dixon-Coles for the team strengths (attack/defence/home advantage) and then fits a
single global lam3 by a recency-weighted 1-D MLE with the strengths held fixed. See the experiment
spec: docs/superpowers/specs/2026-06-22-bivariate-poisson-totals-experiment.md.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from datetime import datetime
from typing import Any

import numpy as np
from scipy.optimize import minimize_scalar
from scipy.stats import poisson

from .dixon_coles import (
    DEFAULT_MAX_GOALS,
    DEFAULT_XI,
    DixonColesModel,
    MatchResult,
    Prediction,
    derive_markets,
)


def bp_score_matrix(
    lam: float, mu: float, lam3: float, max_goals: int = DEFAULT_MAX_GOALS
) -> np.ndarray:
    """Normalised (K+1)x(K+1) bivariate-Poisson matrix M[x, y] = P(home=x, away=y).

    ``lam``/``mu`` are the desired marginal means; ``lam3`` the shared component. lam3 is clamped to
    [0, min(lam, mu)] so the private rates stay non-negative and the marginals are preserved.
    """
    n = max_goals + 1
    lam3 = min(max(lam3, 0.0), lam, mu)
    lam1, lam2 = lam - lam3, mu - lam3
    goals = np.arange(n)
    p1 = poisson.pmf(goals, lam1)
    p2 = poisson.pmf(goals, lam2)

    if lam3 <= 0.0:
        matrix = np.outer(p1, p2)
    else:
        # M[x, y] = sum_{k=0..min(x,y)} Pois(x-k; lam1) Pois(y-k; lam2) Pois(k; lam3).
        matrix = np.zeros((n, n))
        for k in range(n):
            pk = float(poisson.pmf(k, lam3))
            if pk <= 0.0:
                continue
            matrix[k:, k:] += pk * np.outer(p1[: n - k], p2[: n - k])

    np.clip(matrix, 0.0, None, out=matrix)
    total = matrix.sum()
    return matrix / total if total > 0 else np.full_like(matrix, 1.0 / matrix.size)


def _bp_logpmf(
    x: np.ndarray, y: np.ndarray, lam: np.ndarray, mu: np.ndarray, lam3: float
) -> np.ndarray:
    """Per-match log P_BP(x, y | lam, mu, lam3) for arrays of matches (mean-preserving)."""
    lam3 = max(lam3, 0.0)
    lam1 = np.clip(lam - lam3, 1e-12, None)
    lam2 = np.clip(mu - lam3, 1e-12, None)
    prob = np.zeros(x.shape, dtype=float)
    kmax = int(np.minimum(x, y).max()) if x.size else 0
    for k in range(kmax + 1):
        mask = (x >= k) & (y >= k)
        if not mask.any():
            continue
        prob[mask] += (
            poisson.pmf(x[mask] - k, lam1[mask])
            * poisson.pmf(y[mask] - k, lam2[mask])
            * float(poisson.pmf(k, lam3))
        )
    return np.log(np.clip(prob, 1e-300, None))


class BivariatePoissonModel:
    """A fitted bivariate-Poisson model for one competition (satisfies ScorelineModel)."""

    def __init__(
        self,
        team_ids: Sequence[int],
        attack: dict[int, float],
        defense: dict[int, float],
        home_adv: float,
        lam3: float,
        xi: float,
        max_goals: int = DEFAULT_MAX_GOALS,
    ) -> None:
        self.team_ids = list(team_ids)
        self.attack = attack
        self.defense = defense
        self.home_adv = home_adv
        self.lam3 = lam3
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
    ) -> BivariatePoissonModel:
        """Reuse Dixon-Coles for the team strengths, then fit one global shared component lam3 by a
        recency-weighted 1-D MLE with the strengths fixed."""
        matches = list(matches)
        dc = DixonColesModel.fit(matches, ref_date=ref_date, xi=xi, max_goals=max_goals, l2=l2)

        pairs = np.array([dc.lambdas(m.home_team_id, m.away_team_id) for m in matches])
        lam, mu = pairs[:, 0], pairs[:, 1]
        xg = np.array([m.home_goals for m in matches], dtype=float)
        yg = np.array([m.away_goals for m in matches], dtype=float)
        age = np.array([(ref_date - m.utc_date).total_seconds() / 86400.0 for m in matches])
        weights = np.exp(-xi * age)

        lam3_max = float(min(lam.min(), mu.min()))
        if lam3_max <= 1e-6:
            lam3 = 0.0
        else:

            def neg_ll(value: float) -> float:
                return -float((weights * _bp_logpmf(xg, yg, lam, mu, float(value))).sum())

            res = minimize_scalar(neg_ll, bounds=(0.0, lam3_max * 0.99), method="bounded")
            lam3 = float(res.x)

        return cls(
            team_ids=dc.team_ids,
            attack=dc.attack,
            defense=dc.defense,
            home_adv=dc.home_adv,
            lam3=lam3,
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
        matrix = bp_score_matrix(lam, mu, self.lam3, self.max_goals)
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
            "lam3": self.lam3,
            "xi": self.xi,
            "max_goals": self.max_goals,
        }
