"""Scoring a resolved prediction against the actual result."""

from __future__ import annotations

import math

from pitchodds.eval.scoring import score_prediction

# PSV-style heavy home favourite.
PRED = {"p_home": 0.86, "p_draw": 0.09, "p_away": 0.05, "p_over_25": 0.86, "p_btts_yes": 0.61}


def test_scores_a_correct_high_confidence_home_win():
    s = score_prediction(PRED, home_goals=3, away_goals=1)
    assert s["outcome_1x2"] == "home"
    assert s["hit_1x2"] is True
    assert s["rps"] < 0.05  # confident & correct -> tiny RPS
    # 3+1 goals -> over 2.5 (we said 86%); both scored -> BTTS yes (we said 61%).
    # Multi-class Brier sums both classes, so a binary score is 2*error^2.
    assert math.isclose(s["brier_over25"], 2 * (1 - 0.86) ** 2)
    assert math.isclose(s["brier_btts"], 2 * (1 - 0.61) ** 2)


def test_scores_a_wrong_favourite():
    # Same forecast, but it finished 0-2 to the away side.
    s = score_prediction(PRED, home_goals=0, away_goals=2)
    assert s["outcome_1x2"] == "away"
    assert s["hit_1x2"] is False
    assert s["rps"] > 0.5  # confident & wrong -> large RPS
    assert math.isclose(s["logloss_1x2"], -math.log(0.05))  # penalised for the 5% it gave away


def test_draw_outcome_and_under_no_btts():
    s = score_prediction(PRED, home_goals=0, away_goals=0)
    assert s["outcome_1x2"] == "draw"
    assert s["hit_1x2"] is False
    # 0 goals -> under 2.5 (over_idx=1), no BTTS (btts_idx=1)
    assert math.isclose(s["brier_over25"], 2 * 0.86**2)
    assert math.isclose(s["brier_btts"], 2 * 0.61**2)
