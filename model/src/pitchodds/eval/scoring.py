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

# A draw is almost never the single most-likely 1X2 outcome, so a plain argmax "favourite" is
# always a team and, with home advantage, the home side ~2/3 of the time. We score the call we
# actually SHOW: when the top outcome doesn't clear its nearest rival by this gap there is no
# honest favourite ("too close to call"). MUST match web/lib/format.ts TIGHT_GAP.
_TIGHT_GAP = 0.06


def lean_1x2(p_home: float, p_draw: float, p_away: float) -> tuple[str, str]:
    """The 1X2 call we display: (side, kind) where kind is 'team' | 'draw' | 'tight'. Mirrors
    web/lib/format.ts lean1x2 so the live track record scores exactly what users were shown."""
    ranked = sorted(
        zip(_SIDES, (p_home, p_draw, p_away), strict=True), key=lambda t: t[1], reverse=True
    )
    (top_side, top_p), (_, second_p) = ranked[0], ranked[1]
    if top_p - second_p < _TIGHT_GAP:
        return top_side, "tight"
    return top_side, ("draw" if top_side == "draw" else "team")


def score_prediction(pred: Mapping[str, Any], home_goals: int, away_goals: int) -> dict[str, Any]:
    """Score one prediction against the final score. Returns the realised 1X2 outcome plus
    RPS, Brier (1X2 / O-U 2.5 / BTTS), log-loss, and whether the 1X2 CALL WE SHOWED was right.

    ``hit_1x2`` scores the displayed lean, not the raw argmax: a clear team favourite hits iff
    that team won; a "too close to call" (or draw-led) match hits iff it finished level — the
    model declined to name a winner and a draw vindicates that. Every resolved match still counts;
    nothing is excluded. This keeps the public hit rate consistent with the fixtures cards instead
    of structurally crediting the (usually home) marginal favourite."""
    idx = result_1x2_index(home_goals, away_goals)
    f_1x2 = [pred["p_home"], pred["p_draw"], pred["p_away"]]
    over_idx = 0 if is_over_25(home_goals, away_goals) else 1
    btts_idx = 0 if is_btts(home_goals, away_goals) else 1

    side, kind = lean_1x2(pred["p_home"], pred["p_draw"], pred["p_away"])
    actual = _SIDES[idx]
    hit = actual == "draw" if kind in ("tight", "draw") else actual == side

    # Exact-scoreline accuracy (private monitor, admin-only for now): did the model's #1
    # scoreline / any of its top 3 match the final score, and what probability it assigned to
    # its #1 (its own expected hit rate). Null when the prediction predates top_scores.
    top = pred.get("top_scores") or None
    top_hit = top3_hit = None
    p_top = None
    if top:
        top_hit = int(top[0]["home"]) == home_goals and int(top[0]["away"]) == away_goals
        top3_hit = any(
            int(s["home"]) == home_goals and int(s["away"]) == away_goals for s in top[:3]
        )
        p_top = float(top[0]["prob"])

    return {
        "outcome_1x2": actual,
        "rps": rps(f_1x2, idx),
        "brier_1x2": brier(f_1x2, idx),
        "brier_over25": brier([pred["p_over_25"], 1.0 - pred["p_over_25"]], over_idx),
        "brier_btts": brier([pred["p_btts_yes"], 1.0 - pred["p_btts_yes"]], btts_idx),
        "logloss_1x2": log_loss(f_1x2, idx),
        "hit_1x2": hit,
        "top_score_hit": top_hit,
        "top3_score_hit": top3_hit,
        "p_top_score": p_top,
    }
