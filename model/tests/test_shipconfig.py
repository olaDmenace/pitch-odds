"""shipconfig: the gate and the shipping path must derive the same fit configuration."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from pitchodds.model.dixon_coles import DEFAULT_XI, DixonColesModel, MatchResult
from pitchodds.model.national_prior import NEUTRAL_VENUE_COMPETITIONS, PRIOR_L2, goal_baseline
from pitchodds.model.shipconfig import (
    COLD_START_FINISHED,
    COLD_START_L2,
    NEWCOMER_L2,
    competition_xi,
    fit_kwargs,
    load_xi_weights,
    make_ship_fitter,
)


def _matches(n: int, teams: int = 6) -> list[MatchResult]:
    out = []
    for i in range(n):
        h, a = (i % teams) + 1, ((i + 1) % teams) + 1
        out.append(MatchResult(h, a, 2, 1, datetime(2024, 1, 1, tzinfo=UTC) + timedelta(days=i)))
    return out


def test_league_full_data_is_plain_fit():
    kw = fit_kwargs(2021, _matches(COLD_START_FINISHED + 50), {})
    assert kw == {
        "xi": competition_xi(2021),
        "l2": 0.0,
        "prior": None,
        "neutral": False,
        "baseline": 0.0,
        # The league-newcomer guard ships for all domestic leagues (2026-08-16): per-team
        # ridge that only bites thin-sample (promoted) teams.
        "newcomer_l2": NEWCOMER_L2,
    }


def test_xi_defaults_and_loads(tmp_path):
    # Missing file -> everyone on the default decay.
    assert load_xi_weights(tmp_path / "nope.json") == {}
    # Adopted comps come back typed; others fall through to DEFAULT_XI via competition_xi.
    f = tmp_path / "xi_weights.json"
    f.write_text('{"2021": 0.0028}', encoding="utf-8")
    assert load_xi_weights(f) == {2021: 0.0028}
    assert competition_xi(999999) == DEFAULT_XI


def test_league_cold_start_gets_ridge():
    kw = fit_kwargs(2021, _matches(COLD_START_FINISHED - 10), {})
    assert kw["l2"] == COLD_START_L2
    assert kw["prior"] is None and not kw["neutral"]


def test_neutral_tournament_with_ratings_gets_prior_and_baseline():
    assert 2000 in NEUTRAL_VENUE_COMPETITIONS
    matches = _matches(40)
    kw = fit_kwargs(2000, matches, {1: 2000.0})  # team 1 rated -> prior engages
    assert kw["l2"] == PRIOR_L2
    assert kw["prior"] is not None
    assert kw["neutral"] is True
    assert kw["baseline"] == pytest.approx(goal_baseline(matches))


def test_ship_fitter_fits_the_shipped_config():
    # The fitter's model must be identical to fitting directly with fit_kwargs — this IS the
    # gate==ship invariant the calibration record depends on.
    matches = _matches(60)
    ratings = {1: 2000.0, 2: 1800.0}
    ref = matches[-1].utc_date + timedelta(days=1)
    via_fitter = make_ship_fitter(2000, ratings)(matches, ref_date=ref)
    direct = DixonColesModel.fit(matches, ref_date=ref, **fit_kwargs(2000, matches, ratings))
    assert via_fitter.attack == direct.attack
    assert via_fitter.defense == direct.defense
    assert via_fitter.home_adv == direct.home_adv == 0.0  # neutral: pinned during fit
    assert via_fitter.rho == direct.rho
