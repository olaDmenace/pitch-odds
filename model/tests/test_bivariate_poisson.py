"""Bivariate-Poisson: score-matrix correctness + the model fits and predicts."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from math import exp, factorial

import numpy as np

from pitchodds.model.bivariate_poisson import BivariatePoissonModel, bp_score_matrix
from pitchodds.model.dixon_coles import MatchResult


def _pois(rate: float, k: int) -> float:
    return exp(-rate) * rate**k / factorial(k)


def test_bp_reduces_to_independent_poisson_when_lam3_zero():
    m = bp_score_matrix(1.4, 1.1, 0.0, max_goals=10)
    assert np.isclose(m[2, 1], _pois(1.4, 2) * _pois(1.1, 1), atol=1e-9)
    assert np.isclose(m.sum(), 1.0, atol=1e-6)


def test_bp_preserves_marginals_and_induces_positive_correlation():
    indep = bp_score_matrix(1.4, 1.1, 0.0, max_goals=14)
    corr = bp_score_matrix(1.4, 1.1, 0.5, max_goals=14)
    x = np.arange(indep.shape[0])

    # Marginal means are preserved (mean-preserving parameterisation).
    assert np.isclose(x @ corr.sum(1), 1.4, atol=1e-3)
    assert np.isclose(x @ corr.sum(0), 1.1, atol=1e-3)

    def cov(m: np.ndarray) -> float:
        return float((np.outer(x, x) * m).sum() - (x @ m.sum(1)) * (x @ m.sum(0)))

    assert cov(indep) < 1e-6  # independent
    assert cov(corr) > 0.4  # ~lam3
    assert np.isclose(corr.sum(), 1.0, atol=1e-6)


def _league() -> list[MatchResult]:
    cycle = [(1, 2, 2, 0), (2, 1, 1, 1), (1, 3, 3, 0), (3, 1, 0, 2), (2, 3, 2, 1), (3, 2, 1, 1)]
    start = datetime(2025, 1, 1, tzinfo=UTC)
    matches: list[MatchResult] = []
    day = 0
    for _ in range(12):
        for home, away, hg, ag in cycle:
            matches.append(MatchResult(home, away, hg, ag, start + timedelta(days=day)))
            day += 1
    return matches


def test_bp_model_fits_and_predicts_valid_markets():
    matches = _league()
    ref = matches[-1].utc_date + timedelta(days=1)
    model = BivariatePoissonModel.fit(matches, ref_date=ref)

    assert model.knows_team(1) and not model.knows_team(99)
    assert model.lam3 >= 0.0

    p = model.predict(1, 2)
    s = p.markets
    assert {"p_home", "p_draw", "p_away", "p_over_25", "p_btts_yes"} <= set(s)
    assert 0.99 < s["p_home"] + s["p_draw"] + s["p_away"] < 1.01
    assert 0.0 <= s["p_over_25"] <= 1.0 and 0.0 <= s["p_btts_yes"] <= 1.0
    assert np.isclose(p.score_matrix.sum(), 1.0, atol=1e-6)
