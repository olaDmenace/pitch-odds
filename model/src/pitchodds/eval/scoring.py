"""Score a single resolved prediction against the actual result (HANDOVER §7, live).

Pure and testable. Reuses the same metric and outcome helpers as the backtest, so the live
track record and the offline backtest measure calibration identically.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from .baselines import is_btts, is_over_25, result_1x2_index
from .metrics import brier, log_loss, rps

_SIDES = ("home", "draw", "away")


def score_prediction(pred: Mapping[str, Any], home_goals: int, away_goals: int) -> dict[str, Any]:
    """Score one prediction against the final score. Returns the realised 1X2 outcome plus
    RPS, Brier (1X2 / O-U 2.5 / BTTS), log-loss, and whether the model's favourite was right."""
    idx = result_1x2_index(home_goals, away_goals)
    f_1x2 = [pred["p_home"], pred["p_draw"], pred["p_away"]]
    over_idx = 0 if is_over_25(home_goals, away_goals) else 1
    btts_idx = 0 if is_btts(home_goals, away_goals) else 1
    fav_idx = max(range(3), key=lambda i: f_1x2[i])
    return {
        "outcome_1x2": _SIDES[idx],
        "rps": rps(f_1x2, idx),
        "brier_1x2": brier(f_1x2, idx),
        "brier_over25": brier([pred["p_over_25"], 1.0 - pred["p_over_25"]], over_idx),
        "brier_btts": brier([pred["p_btts_yes"], 1.0 - pred["p_btts_yes"]], btts_idx),
        "logloss_1x2": log_loss(f_1x2, idx),
        "hit_1x2": fav_idx == idx,
    }
