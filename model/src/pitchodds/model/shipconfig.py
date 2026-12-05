"""The single source of truth for HOW a competition's Dixon-Coles model is fit in production.

``run_predict`` (the shipping path) and ``run_backtest`` (the calibration gate) must fit the SAME
model configuration — otherwise the public calibration page describes a model we don't ship. That
equivalence used to be an emergent property of two independent thresholds happening to line up;
this module makes it an enforced invariant: both sides derive their fit kwargs from ``fit_kwargs``.

All inputs are derived from the training matches only, so using this inside a walk-forward is
leak-free by construction (the caller guarantees the matches predate the prediction date).
"""

from __future__ import annotations

import json
import os
from collections.abc import Mapping, Sequence
from datetime import datetime
from pathlib import Path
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

# League-newcomer guard: per-team ridge scaled by 1/(1+effective matches). Kills the
# promoted-team pathology (one lost opener -> attack exp(-3) -> "99% certain" markets,
# observed 2026-08-16) while established teams feel ~nothing. Value chosen by the
# early-season walk-forward in scripts/experiment_newcomer.py.
NEWCOMER_L2 = 5.0

# Market blend: each published prediction is mixed, in expected-goals space, with the bookmakers'
# de-vigged consensus when prices exist for the fixture (model/market.py). Evidence:
# scripts/experiment_offline_market.py, 2,895 out-of-sample matches - RPS 0.2050 model,
# 0.2006 at w=0.5, 0.1991 at w=0.8, 0.1985 pure market, every weight significant.
# 0.8 since 2026-12-05 (owner decision; was 0.5 from 2026-11-28): it beats 0.5 on the same
# matches (z -5.1), in both halves of the season, and every league's best weight is 0.8-1.0.
# It is a round, fixed weight, not the optimiser's: the last step to 1.0 is worth 0.0006 RPS and
# would leave the model no say at all. The cost is that a stale or thin odds snapshot now moves
# a number more than it did at 0.5. See docs/MODEL-CHANGELOG.md, 2026-12-05.
# A fixture with no captured price ships the pure model. PITCHODDS_MARKET_BLEND_W overrides
# (0 switches the blend off) without a code change.
MARKET_BLEND_W = 0.8


def market_blend_w() -> float:
    raw = os.getenv("PITCHODDS_MARKET_BLEND_W")
    if raw is None or raw.strip() == "":
        return MARKET_BLEND_W
    try:
        return min(1.0, max(0.0, float(raw)))
    except ValueError:
        return MARKET_BLEND_W


# Per-competition recency decay, chosen by the pre-registered walk-forward experiment
# (scripts/experiment_xi.py -> data/xi_weights.json). Competitions absent from the file keep
# DEFAULT_XI. Loaded here — not in the scripts — so the predictor, the gate, and the guard can
# never disagree about which decay ships.
_XI_FILE = Path(__file__).resolve().parents[3] / "data" / "xi_weights.json"


def load_xi_weights(path: str | Path = _XI_FILE) -> dict[int, float]:
    """{competition_id: xi} adopted by the experiment (empty if the file doesn't exist)."""
    p = Path(path)
    if not p.exists():
        return {}
    raw = json.loads(p.read_text(encoding="utf-8"))
    return {int(k): float(v) for k, v in raw.items() if float(v) > 0.0}


_XI = load_xi_weights()


def competition_xi(competition_id: int) -> float:
    return _XI.get(competition_id, DEFAULT_XI)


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
        "xi": competition_xi(competition_id),
        "l2": l2,
        "prior": prior or None,
        "neutral": neutral,
        "baseline": goal_baseline(results) if neutral else 0.0,
        # Domestic leagues only: rated national-team comps already carry an Elo prior ridge.
        "newcomer_l2": 0.0 if prior else NEWCOMER_L2,
    }


def make_ship_fitter(competition_id: int, ratings: Mapping[int, float]) -> Any:
    """A ScorelineFitter that fits each training window with the SHIPPED configuration.

    Handing this to ``walk_forward`` makes the calibration gate evaluate exactly the model
    ``run_predict`` would ship at that point in time — kwargs are re-derived from every training
    window, so the invariant holds even as thresholds, the prior CSV, or the xi table change."""

    def fitter(
        matches: Sequence[MatchResult],
        *,
        ref_date: datetime,
        xi: float = DEFAULT_XI,  # noqa: ARG001 — protocol arg; the SHIPPED xi wins
        max_goals: int = DEFAULT_MAX_GOALS,
    ) -> DixonColesModel:
        matches = list(matches)
        return DixonColesModel.fit(
            matches,
            ref_date=ref_date,
            max_goals=max_goals,
            **fit_kwargs(competition_id, matches, ratings),
        )

    return fitter
