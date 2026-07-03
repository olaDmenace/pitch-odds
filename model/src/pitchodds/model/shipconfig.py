"""The single source of truth for HOW a competition's Dixon-Coles model is fit in production.

``run_predict`` (the shipping path) and ``run_backtest`` (the calibration gate) must fit the SAME
model configuration — otherwise the public calibration page describes a model we don't ship. That
equivalence used to be an emergent property of two independent thresholds happening to line up;
this module makes it an enforced invariant: both sides derive their fit kwargs from ``fit_kwargs``.

All inputs are derived from the training matches only, so using this inside a walk-forward is
leak-free by construction (the caller guarantees the matches predate the prediction date).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import datetime
from typing import Any

from .dixon_coles import DEFAULT_MAX_GOALS, DEFAULT_XI, DixonColesModel, MatchResult
from .national_prior import (
    NEUTRAL_VENUE_COMPETITIONS,
    PRIOR_L2,
    build_prior,
    goal_baseline,
)

# Below COLD_START_FINISHED matches the fit is cold-start: still predict (so fixtures appear) but
# regularise with a ridge so a sparse competition doesn't produce overconfident probabilities.
COLD_START_FINISHED = 100
COLD_START_L2 = 3.0


def fit_kwargs(
    competition_id: int,
    results: Sequence[MatchResult],
    ratings: Mapping[int, float],
) -> dict[str, Any]:
    """The exact ``DixonColesModel.fit`` keyword configuration production ships for this
    competition given this training set: Elo prior + PRIOR_L2 for rated national-team comps,
    cold-start ridge under COLD_START_FINISHED matches, and neutral-venue handling (home_adv
    pinned to 0, goal level anchored to the data) for the World Cup / Euros."""
    team_ids = sorted({r.home_team_id for r in results} | {r.away_team_id for r in results})
    prior = build_prior(ratings, team_ids)
    if prior:
        l2 = PRIOR_L2
    elif len(results) < COLD_START_FINISHED:
        l2 = COLD_START_L2
    else:
        l2 = 0.0
    neutral = competition_id in NEUTRAL_VENUE_COMPETITIONS
    return {
        "l2": l2,
        "prior": prior or None,
        "neutral": neutral,
        "baseline": goal_baseline(results) if neutral else 0.0,
    }


def make_ship_fitter(competition_id: int, ratings: Mapping[int, float]) -> Any:
    """A ScorelineFitter that fits each training window with the SHIPPED configuration.

    Handing this to ``walk_forward`` makes the calibration gate evaluate exactly the model
    ``run_predict`` would ship at that point in time — kwargs are re-derived from every training
    window, so the invariant holds even as thresholds or the prior CSV change."""

    def fitter(
        matches: Sequence[MatchResult],
        *,
        ref_date: datetime,
        xi: float = DEFAULT_XI,
        max_goals: int = DEFAULT_MAX_GOALS,
    ) -> DixonColesModel:
        matches = list(matches)
        return DixonColesModel.fit(
            matches,
            ref_date=ref_date,
            xi=xi,
            max_goals=max_goals,
            **fit_kwargs(competition_id, matches, ratings),
        )

    return fitter
