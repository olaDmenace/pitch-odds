"""xG-blend fitter: w=0 == Dixon-Coles exactly; blend shifts toward xG; missing xG falls back."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import numpy as np

from pitchodds.model.dixon_coles import DixonColesModel, MatchResult
from pitchodds.model.xg_blend import XgBlendModel, _blended_targets, make_xg_blend_fitter

_CYCLE = [(1, 2, 3, 1), (2, 1, 2, 2), (1, 3, 4, 0), (3, 1, 0, 3), (2, 3, 2, 2), (3, 2, 1, 4)]


def _league(xg_scale_home: float | None = 1.0) -> list[MatchResult]:
    """A small round-robin. xg_scale_home scales home xG vs goals; None => no xG at all."""
    start = datetime(2025, 1, 1, tzinfo=UTC)
    matches, day = [], 0
    for _ in range(12):
        for home, away, hg, ag in _CYCLE:
            if xg_scale_home is None:
                xh = xa = None
            else:
                xh, xa = hg * xg_scale_home, float(ag)
            matches.append(
                MatchResult(home, away, hg, ag, start + timedelta(days=day), xg_home=xh, xg_away=xa)
            )
            day += 1
    return matches


def test_w0_reproduces_dixon_coles_exactly():
    matches = _league()
    ref = matches[-1].utc_date + timedelta(days=1)
    dc = DixonColesModel.fit(matches, ref_date=ref)
    xb = XgBlendModel.fit(matches, ref_date=ref, w=0.0)
    p_dc = dc.predict(1, 2).markets
    p_xb = xb.predict(1, 2).markets
    for k in ("p_home", "p_draw", "p_away", "p_over_25", "p_btts_yes"):
        assert np.isclose(p_dc[k], p_xb[k], atol=1e-9)


def test_blend_shifts_strength_toward_xg():
    # Home xG inflated 1.5x vs goals -> w=1 should raise predicted home rate vs w=0.
    matches = _league(xg_scale_home=1.5)
    ref = matches[-1].utc_date + timedelta(days=1)
    lam0 = XgBlendModel.fit(matches, ref_date=ref, w=0.0).lambdas(1, 2)[0]
    lam1 = XgBlendModel.fit(matches, ref_date=ref, w=1.0).lambdas(1, 2)[0]
    assert lam1 > lam0


def test_neutral_venue_drops_home_advantage_for_blend():
    # w=1 takes the blend's own lambdas() (not the DC delegate), so it needs the neutral path too.
    matches = _league(xg_scale_home=1.5)
    ref = matches[-1].utc_date + timedelta(days=1)
    model = XgBlendModel.fit(matches, ref_date=ref, w=1.0)
    assert model.home_adv > 0
    lam_home = model.lambdas(1, 2)[0]
    lam_neutral, mu_neutral = model.lambdas(1, 2, neutral=True)
    assert lam_neutral < lam_home
    # Symmetric without a venue effect: (1 vs 2) mirrors (2 vs 1).
    lam_ba, mu_ba = model.lambdas(2, 1, neutral=True)
    assert np.isclose(lam_neutral, mu_ba) and np.isclose(mu_neutral, lam_ba)


def test_blended_target_uses_goals_when_xg_missing_else_blends():
    start = datetime(2025, 1, 1, tzinfo=UTC)
    matches = [
        MatchResult(1, 2, 3, 1, start, xg_home=2.0, xg_away=0.5),  # has xG
        MatchResult(2, 1, 0, 2, start, xg_home=None, xg_away=None),  # no xG -> goals
    ]
    th, ta = _blended_targets(matches, w=0.5)
    # Row 0 blends: 0.5*2.0 + 0.5*3 = 2.5 ; 0.5*0.5 + 0.5*1 = 0.75
    assert np.isclose(th[0], 2.5) and np.isclose(ta[0], 0.75)
    # Row 1 has no xG -> exactly the goals, regardless of w.
    assert th[1] == 0.0 and ta[1] == 2.0


def test_missing_xg_makes_weight_irrelevant():
    # With no xG anywhere, the blended target is goals regardless of w, so any two w>0 fits match.
    matches = _league(xg_scale_home=None)
    ref = matches[-1].utc_date + timedelta(days=1)
    half = XgBlendModel.fit(matches, ref_date=ref, w=0.5).predict(1, 2).markets
    full = XgBlendModel.fit(matches, ref_date=ref, w=1.0).predict(1, 2).markets
    for k in ("p_home", "p_draw", "p_away"):
        assert np.isclose(half[k], full[k], atol=1e-9)


def test_fitter_factory_matches_scorelinefitter_protocol():
    matches = _league()
    ref = matches[-1].utc_date + timedelta(days=1)
    fitter = make_xg_blend_fitter(0.5)
    model = fitter(matches, ref_date=ref, xi=0.0018, max_goals=10)
    s = model.predict(1, 2).markets
    assert 0.99 < s["p_home"] + s["p_draw"] + s["p_away"] < 1.01
    assert np.isclose(model.predict(1, 2).score_matrix.sum(), 1.0, atol=1e-6)
