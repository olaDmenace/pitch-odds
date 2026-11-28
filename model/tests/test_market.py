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


# --- shipped blend: consensus across books + a prediction rebuilt from one matrix ----------


def _model_pred(lam: float = 1.9, mu: float = 0.8):
    from pitchodds.model.dixon_coles import Prediction

    matrix = score_matrix(lam, mu, -0.08, 10)
    return Prediction(1, 2, lam, mu, matrix, derive_markets(matrix))


def test_consensus_uses_latest_snapshot_per_book_and_averages_devigged():
    from pitchodds.model.market import consensus_view

    rows = [
        # stale snapshot for the same book - must be ignored
        {
            "bookmaker": "a",
            "market": "1x2",
            "captured_at": "2026-08-01T06:00:00Z",
            "home": 5.0,
            "draw": 4.0,
            "away": 1.6,
        },
        {
            "bookmaker": "a",
            "market": "1x2",
            "captured_at": "2026-08-02T06:00:00Z",
            "home": 2.0,
            "draw": 3.5,
            "away": 3.8,
        },
        {
            "bookmaker": "b",
            "market": "1x2",
            "captured_at": "2026-08-02T06:00:00Z",
            "home": 2.1,
            "draw": 3.4,
            "away": 3.6,
        },
        {
            "bookmaker": "a",
            "market": "ou25",
            "captured_at": "2026-08-02T06:00:00Z",
            "over": 1.9,
            "under": 1.9,
        },
    ]
    view = consensus_view(rows)
    assert view is not None
    assert view.p_home + view.p_draw + view.p_away == pytest.approx(1.0)
    assert view.p_home > view.p_away  # the stale away-favourite row did not leak in
    assert view.p_over == pytest.approx(0.5)


def test_consensus_is_none_without_a_usable_1x2_price():
    from pitchodds.model.market import consensus_view

    assert consensus_view([]) is None
    half_priced = [
        {
            "bookmaker": "a",
            "market": "1x2",
            "captured_at": "t",
            "home": 2.0,
            "draw": None,
            "away": 3.0,
        }
    ]
    assert consensus_view(half_priced) is None
    only_totals = [
        {"bookmaker": "a", "market": "ou25", "captured_at": "t", "over": 1.9, "under": 1.9}
    ]
    assert consensus_view(only_totals) is None


def test_blend_prediction_zero_weight_is_the_model_untouched():
    from pitchodds.model.market import MarketView, blend_prediction

    pred = _model_pred()
    assert blend_prediction(pred, MarketView(0.3, 0.3, 0.4, None), 0.0, -0.08) is pred


def test_blend_prediction_moves_toward_market_and_stays_one_matrix():
    from pitchodds.model.market import MarketView, blend_prediction

    pred = _model_pred()  # model: strong home favourite
    market = MarketView(0.40, 0.28, 0.32, 0.48)  # market: far less sure
    half = blend_prediction(pred, market, 0.5, -0.08)
    full = blend_prediction(pred, market, 1.0, -0.08)

    # monotone: model > half-blend > market on the home win
    assert pred.markets["p_home"] > half.markets["p_home"] > full.markets["p_home"]
    assert full.markets["p_home"] == pytest.approx(0.40, abs=0.03)
    # still a proper distribution, and every market is a sum of that one matrix
    assert float(half.score_matrix.sum()) == pytest.approx(1.0, abs=1e-6)
    rebuilt = derive_markets(half.score_matrix)
    for key in ("p_home", "p_draw", "p_away", "p_over_25", "p_btts_yes"):
        assert half.markets[key] == pytest.approx(rebuilt[key])
    total = half.markets["p_home"] + half.markets["p_draw"] + half.markets["p_away"]
    assert total == pytest.approx(1.0, abs=1e-6)


def test_ship_weight_reads_the_env_override(monkeypatch):
    from pitchodds.model.shipconfig import MARKET_BLEND_W, market_blend_w

    monkeypatch.delenv("PITCHODDS_MARKET_BLEND_W", raising=False)
    assert market_blend_w() == MARKET_BLEND_W
    monkeypatch.setenv("PITCHODDS_MARKET_BLEND_W", "0")
    assert market_blend_w() == 0.0
    monkeypatch.setenv("PITCHODDS_MARKET_BLEND_W", "7")
    assert market_blend_w() == 1.0
    monkeypatch.setenv("PITCHODDS_MARKET_BLEND_W", "not-a-number")
    assert market_blend_w() == MARKET_BLEND_W
