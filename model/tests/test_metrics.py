"""Scoring metrics, checked against hand-computed values."""

from __future__ import annotations

import math

from pitchodds.eval.metrics import (
    brier,
    brier_decomposition,
    log_loss,
    reliability_bins,
    rps,
)


def test_brier_decomposition_constant_forecast_is_pure_uncertainty():
    # Forecast always the base rate (0.4): no calibration error, no discrimination.
    predicted = [0.4] * 100
    occurred = [True] * 40 + [False] * 60
    d = brier_decomposition(predicted, occurred)
    assert abs(d["reliability"]) < 1e-9
    assert abs(d["resolution"]) < 1e-9
    assert abs(d["uncertainty"] - 0.24) < 1e-9  # 0.4 * 0.6


def test_brier_decomposition_rewards_resolution():
    # Calibrated and discriminating: 0.9 happens 90%, 0.1 happens 10%.
    predicted = [0.9] * 100 + [0.1] * 100
    occurred = [True] * 90 + [False] * 10 + [True] * 10 + [False] * 90
    d = brier_decomposition(predicted, occurred)
    assert d["reliability"] < 1e-6
    assert d["resolution"] > 0.1
    assert d["resolution"] > d["reliability"]  # => beats the base rate on Brier
    assert math.isclose(d["brier"], d["reliability"] - d["resolution"] + d["uncertainty"])


def test_brier_decomposition_empty_is_zero():
    d = brier_decomposition([], [])
    assert d["n"] == 0 and d["resolution"] == 0.0 and d["uncertainty"] == 0.0


def test_rps_perfect_and_worst():
    assert rps([1.0, 0.0, 0.0], 0) == 0.0  # certain & correct
    assert rps([1.0, 0.0, 0.0], 2) == 1.0  # certain & maximally wrong (home vs away)


def test_rps_rewards_adjacent_over_distant_error():
    # Predicting draw when it was a home win is "closer" than predicting away.
    forecast = [0.0, 1.0, 0.0]
    assert rps(forecast, 0) < rps([0.0, 0.0, 1.0], 0)


def test_rps_known_value():
    # forecast [.5,.3,.2], home win: (.5-1)^2 + (.8-1)^2 = .25 + .04 = .29; /2 = .145
    assert math.isclose(rps([0.5, 0.3, 0.2], 0), 0.145, rel_tol=1e-12)


def test_brier_values():
    assert brier([1.0, 0.0, 0.0], 0) == 0.0
    assert math.isclose(brier([0.5, 0.5], 0), 0.5)  # binary coin flip
    # [.5,.3,.2], outcome home: .25 + .09 + .04 = .38
    assert math.isclose(brier([0.5, 0.3, 0.2], 0), 0.38, rel_tol=1e-12)


def test_log_loss_values():
    assert log_loss([1.0, 0.0, 0.0], 0) == 0.0
    assert math.isclose(log_loss([0.5, 0.5], 0), math.log(2))
    # clamped, not inf, when the truth had zero mass
    assert log_loss([1.0, 0.0, 0.0], 1) > 30.0


def test_reliability_bins_perfect_calibration():
    # Half the predictions are 0.2 with 20% occurrence, half are 0.8 with 80% occurrence.
    preds = [0.2] * 10 + [0.8] * 10
    occ = [True, True] + [False] * 8 + [True] * 8 + [False, False]
    bins = reliability_bins(preds, occ, n_bins=10)
    assert len(bins) == 2
    for b in bins:
        assert math.isclose(b["mean_predicted"], b["observed"], abs_tol=1e-9)
        assert b["count"] == 10
