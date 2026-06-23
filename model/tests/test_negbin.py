"""Negative-Binomial: pmf/overdispersion correctness + the model fits and predicts."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import numpy as np
from scipy.stats import poisson

from pitchodds.model.dixon_coles import MatchResult
from pitchodds.model.negbin import NegBinModel, nb_pmf, nb_score_matrix


def test_nb_reduces_to_poisson_for_large_phi():
    goals = np.arange(11)
    assert np.allclose(nb_pmf(goals, 1.4, phi=1e6), poisson.pmf(goals, 1.4), atol=1e-6)


def test_nb_is_overdispersed_for_finite_phi():
    goals = np.arange(60)
    mean = 1.5
    nb = nb_pmf(goals, mean, phi=4.0)
    var = float((goals**2 * nb).sum() - (goals * nb).sum() ** 2)
    assert var > mean + 1e-3  # Poisson variance == mean; NB is larger
    # Fatter tail: more total mass on >=3 goals at the same mean.
    assert nb[3:].sum() > poisson.pmf(goals, mean)[3:].sum()


def test_nb_score_matrix_normalises():
    assert np.isclose(nb_score_matrix(1.4, 1.1, 5.0, max_goals=12).sum(), 1.0, atol=1e-6)


def _league() -> list[MatchResult]:
    cycle = [(1, 2, 3, 1), (2, 1, 2, 2), (1, 3, 4, 0), (3, 1, 0, 3), (2, 3, 2, 2), (3, 2, 1, 4)]
    start = datetime(2025, 1, 1, tzinfo=UTC)
    matches: list[MatchResult] = []
    day = 0
    for _ in range(12):
        for home, away, hg, ag in cycle:
            matches.append(MatchResult(home, away, hg, ag, start + timedelta(days=day)))
            day += 1
    return matches


def test_nb_model_fits_and_predicts_valid_markets():
    matches = _league()
    ref = matches[-1].utc_date + timedelta(days=1)
    model = NegBinModel.fit(matches, ref_date=ref)

    assert model.knows_team(1) and not model.knows_team(99)
    assert model.phi > 0.0

    p = model.predict(1, 2)
    s = p.markets
    assert {"p_home", "p_draw", "p_away", "p_over_25", "p_btts_yes"} <= set(s)
    assert 0.99 < s["p_home"] + s["p_draw"] + s["p_away"] < 1.01
    assert np.isclose(p.score_matrix.sum(), 1.0, atol=1e-6)
