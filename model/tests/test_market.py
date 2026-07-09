"""Market module: de-vig, lambda inversion round-trip, and blend arithmetic."""

from __future__ import annotations

import pytest

from pitchodds.model.dixon_coles import derive_markets, score_matrix
from pitchodds.model.market import (
    MarketView,
    blend_lambdas,
    devig,
    implied_lambdas,
    market_view,
)


def test_devig_sums_to_one_and_orders():
    p = devig(1.5, 4.0, 6.0)
    assert sum(p) == pytest.approx(1.0)
    assert p[0] > p[1] > p[2]  # shorter odds -> higher probability


def test_devig_rejects_invalid():
    with pytest.raises(ValueError):
        devig(1.5, 0.0, 6.0)
    with pytest.raises(ValueError):
        devig(1.5, None, 6.0)


def test_market_view_with_and_without_totals():
    v = market_view(2.0, 3.4, 3.8, over=1.9, under=1.9)
    assert v.p_over == pytest.approx(0.5)
    v2 = market_view(2.0, 3.4, 3.8)
    assert v2.p_over is None


def test_inversion_round_trip():
    # Build a matrix from known lambdas, read its market probabilities, invert them back:
    # the recovered lambdas must be close to the originals.
    for lam, mu in [(1.6, 1.1), (1.0, 1.0), (2.3, 0.7)]:
        mk = derive_markets(score_matrix(lam, mu, -0.05, 10))
        view = MarketView(mk["p_home"], mk["p_draw"], mk["p_away"], mk["p_over_25"])
        lh, la = implied_lambdas(view)
        assert lh == pytest.approx(lam, abs=0.05)
        assert la == pytest.approx(mu, abs=0.05)


def test_inversion_without_totals_still_reasonable():
    mk = derive_markets(score_matrix(1.5, 1.2, -0.05, 10))
    view = MarketView(mk["p_home"], mk["p_draw"], mk["p_away"], None)
    lh, la = implied_lambdas(view)
    # Supremacy is pinned by 1X2; level leans on the draw price — looser tolerance.
    assert lh - la == pytest.approx(0.3, abs=0.12)
    assert lh == pytest.approx(1.5, abs=0.25)


def test_blend_endpoints_and_midpoint():
    assert blend_lambdas(1.4, 1.0, 1.8, 0.8, 0.0) == (1.4, 1.0)
    assert blend_lambdas(1.4, 1.0, 1.8, 0.8, 1.0) == (1.8, 0.8)
    bh, ba = blend_lambdas(1.4, 1.0, 1.8, 0.8, 0.5)
    assert bh == pytest.approx(1.6)
    assert ba == pytest.approx(0.9)
