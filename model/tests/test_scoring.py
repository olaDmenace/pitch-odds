"""Scoring a resolved prediction against the actual result."""

from __future__ import annotations

import math

from pitchodds.eval.scoring import score_prediction

# PSV-style heavy home favourite.
PRED = {"p_home": 0.86, "p_draw": 0.09, "p_away": 0.05, "p_over_25": 0.86, "p_btts_yes": 0.61}
# Near-even match: home edges it (argmax) but by < TIGHT_GAP -> shown as "too close to call".
TIGHT = {"p_home": 0.39, "p_draw": 0.34, "p_away": 0.27, "p_over_25": 0.5, "p_btts_yes": 0.5}
# The draw genuinely leads by a clear margin.
DRAW_LED = {"p_home": 0.25, "p_draw": 0.45, "p_away": 0.30, "p_over_25": 0.5, "p_btts_yes": 0.5}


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


def test_too_close_to_call_hits_only_on_a_draw():
    # We declined to name a winner: a draw vindicates the call, a win does not.
    assert score_prediction(TIGHT, home_goals=1, away_goals=1)["hit_1x2"] is True
    assert score_prediction(TIGHT, home_goals=2, away_goals=1)["hit_1x2"] is False
    # The marginal (home) favourite winning is NOT credited — this is the home-skew we removed.
    assert score_prediction(TIGHT, home_goals=1, away_goals=0)["hit_1x2"] is False


def test_draw_led_call_hits_on_a_draw():
    assert score_prediction(DRAW_LED, home_goals=0, away_goals=0)["hit_1x2"] is True
    assert score_prediction(DRAW_LED, home_goals=2, away_goals=0)["hit_1x2"] is False


class TestScorelineMonitor:
    PRED = {
        "p_home": 0.55,
        "p_draw": 0.25,
        "p_away": 0.20,
        "p_over_25": 0.5,
        "p_btts_yes": 0.5,
        "top_scores": [
            {"home": 2, "away": 1, "prob": 0.11},
            {"home": 1, "away": 0, "prob": 0.10},
            {"home": 1, "away": 1, "prob": 0.09},
            {"home": 2, "away": 0, "prob": 0.08},
        ],
    }

    def test_top_score_hit(self):
        s = score_prediction(self.PRED, 2, 1)
        assert s["top_score_hit"] is True
        assert s["top3_score_hit"] is True
        assert s["p_top_score"] == 0.11

    def test_top3_hit_without_top1(self):
        s = score_prediction(self.PRED, 1, 1)
        assert s["top_score_hit"] is False
        assert s["top3_score_hit"] is True

    def test_full_miss(self):
        s = score_prediction(self.PRED, 0, 3)
        assert s["top_score_hit"] is False
        assert s["top3_score_hit"] is False

    def test_null_when_prediction_has_no_top_scores(self):
        pred = {k: v for k, v in self.PRED.items() if k != "top_scores"}
        s = score_prediction(pred, 1, 0)
        assert s["top_score_hit"] is None
        assert s["top3_score_hit"] is None
        assert s["p_top_score"] is None
