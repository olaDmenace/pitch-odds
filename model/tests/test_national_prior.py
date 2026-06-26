"""External Elo prior: build_prior shape + the prior actually steering a data-starved fit."""

from __future__ import annotations

from datetime import UTC, datetime

from pitchodds.model.dixon_coles import DixonColesModel, MatchResult
from pitchodds.model.national_prior import build_prior, load_ratings


def test_build_prior_orders_by_rating_and_centres():
    prior = build_prior({1: 2100.0, 2: 1700.0}, [1, 2, 3])
    a1, d1 = prior[1]
    a2, d2 = prior[2]
    a3, d3 = prior[3]  # unrated -> sits at the reference
    # Stronger Elo -> higher attack prior, lower (more negative) defence prior.
    assert a1 > a3 > a2
    assert d1 < d3 < d2
    # Attack priors are centred (sum ~ 0) for sum-zero compatibility.
    assert abs(a1 + a2 + a3) < 1e-9
    # Attack/defence are mirror images by construction.
    assert abs(a1 + d1) < 1e-9


def test_build_prior_empty_when_no_team_rated():
    assert build_prior({999: 2000.0}, [1, 2, 3]) == {}


def test_load_ratings_missing_file_is_empty(tmp_path):
    assert load_ratings(tmp_path / "nope.csv") == {}


def _symmetric_matches() -> list[MatchResult]:
    """A and B (1, 2) draw with each other and split vs C (3): no signal to separate A from B."""
    d = datetime(2026, 6, 1, tzinfo=UTC)
    return [
        MatchResult(1, 2, 1, 1, d),
        MatchResult(2, 1, 1, 1, d),
        MatchResult(1, 3, 1, 1, d),
        MatchResult(3, 1, 1, 1, d),
        MatchResult(2, 3, 1, 1, d),
        MatchResult(3, 2, 1, 1, d),
    ]


def test_prior_separates_teams_the_data_cannot():
    ref = datetime(2026, 6, 8, tzinfo=UTC)
    matches = _symmetric_matches()
    # Without a prior, identical results -> ~identical strengths.
    flat = DixonColesModel.fit(matches, ref_date=ref, l2=3.0)
    assert abs(flat.attack[1] - flat.attack[2]) < 1e-3
    # With an Elo prior (team 1 elite, team 2 weak), the fit ranks 1 above 2 despite equal results.
    prior = build_prior({1: 2100.0, 2: 1600.0}, [1, 2, 3])
    steered = DixonColesModel.fit(matches, ref_date=ref, l2=3.0, prior=prior)
    assert steered.attack[1] > steered.attack[2] + 0.1
    net1 = steered.attack[1] - steered.defense[1]
    net2 = steered.attack[2] - steered.defense[2]
    assert net1 > net2  # net strength (scores more, concedes less) follows the prior
