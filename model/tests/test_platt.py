"""Platt recalibration: identity fallbacks, recovering a known miscalibration, OOF lift split."""

from __future__ import annotations

import math

import numpy as np

from pitchodds.eval.platt import PlattCalibrator, recalibration_lift


def test_identity_map_is_a_no_op():
    cal = PlattCalibrator.identity()
    for p in (0.05, 0.4, 0.73, 0.99):
        assert math.isclose(cal.apply(p), p, abs_tol=1e-6)


def test_fit_falls_back_to_identity_on_degenerate_input():
    # Too few samples, and all-same outcomes (perfect separation) -> no recalibration.
    assert PlattCalibrator.fit([0.5] * 10, [True] * 10) == PlattCalibrator.identity()
    assert PlattCalibrator.fit([0.3] * 200, [True] * 200) == PlattCalibrator.identity()


def test_fit_corrects_a_known_overconfidence():
    # Model probs are overconfident: the true rate is a shrunk sigmoid(0.5 * logit(p)).
    xs = np.linspace(0.05, 0.95, 19)
    k = 60
    probs: list[float] = []
    outs: list[bool] = []
    for x in xs:
        true_p = 1.0 / (1.0 + math.exp(-(0.5 * math.log(x / (1.0 - x)))))
        pos = round(true_p * k)
        probs += [float(x)] * k
        outs += [True] * pos + [False] * (k - pos)

    cal = PlattCalibrator.fit(probs, outs)
    raw = sum((p - o) ** 2 for p, o in zip(probs, outs, strict=True)) / len(probs)
    recal = sum((cal.apply(p) - o) ** 2 for p, o in zip(probs, outs, strict=True)) / len(probs)
    assert recal < raw  # recalibration reduces Brier on a genuinely miscalibrated input
    assert 0.3 < cal.a < 0.8  # recovered slope is near the true 0.5


def test_recalibration_lift_needs_enough_data_then_returns_metrics():
    assert recalibration_lift([(0.5, True), (0.5, False)]) is None
    pairs = [(0.6, i % 2 == 0) for i in range(300)]
    lift = recalibration_lift(pairs)
    assert lift is not None
    assert {"n_eval", "brier_raw", "brier_platt", "brier_base"} <= set(lift)
