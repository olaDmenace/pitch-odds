"""Walk-forward backtest harness (HANDOVER.md §7, §11).

Time-series discipline is the whole point: matches are grouped by kickoff date and each
date-group is predicted by a model fit ONLY on matches before that date. Refitting can be
throttled (``refit_every``) to bound runtime — that only ever *withholds* recent past data
from a fold, never leaks future data, so it stays valid. We compare the Dixon-Coles model
against two naive baselines (base rates, always-home) on the SAME evaluated matches.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from itertools import groupby

from ..model.dixon_coles import DEFAULT_MAX_GOALS, DEFAULT_XI, DixonColesModel, MatchResult
from ..model.scoreline import ScorelineFitter, ScorelineModel
from .baselines import (
    ALWAYS_HOME_1X2,
    BaseRates,
    is_btts,
    is_over_25,
    result_1x2_index,
)
from .metrics import brier, brier_decomposition, log_loss, reliability_bins, rps


@dataclass(frozen=True)
class MetricSet:
    n: int
    rps: float
    brier_1x2: float
    logloss_1x2: float
    brier_over25: float
    logloss_over25: float
    brier_btts: float
    logloss_btts: float


@dataclass(frozen=True)
class BacktestResult:
    n_test_matches: int
    n_skipped: int
    model: MetricSet
    base_rate: MetricSet
    always_home_rps: float
    reliability_home: list[dict[str, float]]
    # Totals diagnostics: reliability curves + Murphy decompositions (reliability/resolution/
    # uncertainty) for the Over/Under 2.5 and BTTS markets. A market beats the base rate on Brier
    # iff its resolution exceeds its reliability term.
    over_reliability: list[dict[str, float]]
    btts_reliability: list[dict[str, float]]
    over_decomp: dict[str, float]
    btts_decomp: dict[str, float]
    # Ordered out-of-fold (predicted_prob, outcome) pairs, for measuring recalibration leak-free.
    over_pairs: list[tuple[float, bool]]
    btts_pairs: list[tuple[float, bool]]

    @property
    def beats_base_rate(self) -> bool:
        return self.model.rps < self.base_rate.rps

    @property
    def beats_always_home(self) -> bool:
        return self.model.rps < self.always_home_rps

    @property
    def beats_base_rate_over25(self) -> bool:
        """Over/Under 2.5 gate: beat the base-rate forecast on Brier."""
        return self.model.brier_over25 < self.base_rate.brier_over25

    @property
    def beats_base_rate_btts(self) -> bool:
        """Both-teams-to-score gate: beat the base-rate forecast on Brier."""
        return self.model.brier_btts < self.base_rate.brier_btts


class _Accumulator:
    """Sums the three-market metrics over evaluated matches; averages at the end."""

    def __init__(self) -> None:
        self.n = 0
        self._rps = self._b1 = self._l1 = 0.0
        self._bo = self._lo = self._bb = self._lb = 0.0

    def add(
        self,
        f_1x2: Sequence[float],
        idx_1x2: int,
        f_over: Sequence[float],
        idx_over: int,
        f_btts: Sequence[float],
        idx_btts: int,
    ) -> None:
        self.n += 1
        self._rps += rps(f_1x2, idx_1x2)
        self._b1 += brier(f_1x2, idx_1x2)
        self._l1 += log_loss(f_1x2, idx_1x2)
        self._bo += brier(f_over, idx_over)
        self._lo += log_loss(f_over, idx_over)
        self._bb += brier(f_btts, idx_btts)
        self._lb += log_loss(f_btts, idx_btts)

    def result(self) -> MetricSet:
        n = max(self.n, 1)
        return MetricSet(
            n=self.n,
            rps=self._rps / n,
            brier_1x2=self._b1 / n,
            logloss_1x2=self._l1 / n,
            brier_over25=self._bo / n,
            logloss_over25=self._lo / n,
            brier_btts=self._bb / n,
            logloss_btts=self._lb / n,
        )


def walk_forward(
    matches: Sequence[MatchResult],
    *,
    xi: float = DEFAULT_XI,
    max_goals: int = DEFAULT_MAX_GOALS,
    warmup_matches: int = 380,
    refit_every: int = 1,
    min_test_date: datetime | None = None,
    fitter: ScorelineFitter = DixonColesModel.fit,
) -> BacktestResult:
    """Run the walk-forward evaluation over ``matches`` (a single competition).

    - ``warmup_matches``: don't evaluate until at least this many prior matches exist
      (early folds have too little history to be meaningful).
    - ``refit_every``: refit the model every N date-groups; baselines refit alongside.
    - ``min_test_date``: if given, only date-groups on/after it are evaluated (everything
      earlier is training) — used to score the most recent season.
    """
    ordered = sorted(matches, key=lambda m: m.utc_date)
    date_groups = [
        (day, list(group)) for day, group in groupby(ordered, key=lambda m: m.utc_date.date())
    ]

    model_acc = _Accumulator()
    base_acc = _Accumulator()
    ah_rps_sum = 0.0
    rel_pred: list[float] = []
    rel_occ: list[bool] = []
    over_pred: list[float] = []
    over_occ: list[bool] = []
    btts_pred: list[float] = []
    btts_occ: list[bool] = []
    n_skipped = 0

    train: list[MatchResult] = []
    model: ScorelineModel | None = None
    rates: BaseRates | None = None
    groups_since_fit = 0

    for _day, group in date_groups:
        group_date = group[0].utc_date
        in_test_window = min_test_date is None or group_date >= min_test_date
        ready = len(train) >= warmup_matches

        if in_test_window and ready:
            if model is None or groups_since_fit >= refit_every:
                model = fitter(train, ref_date=group_date, xi=xi, max_goals=max_goals)
                rates = BaseRates.from_matches(train)
                groups_since_fit = 0
            groups_since_fit += 1

            for m in group:
                if not (model.knows_team(m.home_team_id) and model.knows_team(m.away_team_id)):
                    n_skipped += 1  # team unseen in training — not predictable, skip for all
                    continue

                idx = result_1x2_index(m.home_goals, m.away_goals)
                over_idx = 0 if is_over_25(m.home_goals, m.away_goals) else 1
                btts_idx = 0 if is_btts(m.home_goals, m.away_goals) else 1

                mk = model.predict(m.home_team_id, m.away_team_id).markets
                model_acc.add(
                    [mk["p_home"], mk["p_draw"], mk["p_away"]],
                    idx,
                    [mk["p_over_25"], mk["p_under_25"]],
                    over_idx,
                    [mk["p_btts_yes"], mk["p_btts_no"]],
                    btts_idx,
                )
                base_acc.add(
                    rates.forecast_1x2,
                    idx,
                    [rates.p_over_25, 1.0 - rates.p_over_25],
                    over_idx,
                    [rates.p_btts_yes, 1.0 - rates.p_btts_yes],
                    btts_idx,
                )
                ah_rps_sum += rps(ALWAYS_HOME_1X2, idx)
                rel_pred.append(mk["p_home"])
                rel_occ.append(idx == 0)
                over_pred.append(mk["p_over_25"])
                over_occ.append(over_idx == 0)
                btts_pred.append(mk["p_btts_yes"])
                btts_occ.append(btts_idx == 0)

        # The whole group is now history for every later group.
        train.extend(group)

    model_metrics = model_acc.result()
    return BacktestResult(
        n_test_matches=model_metrics.n,
        n_skipped=n_skipped,
        model=model_metrics,
        base_rate=base_acc.result(),
        always_home_rps=ah_rps_sum / max(model_metrics.n, 1),
        reliability_home=reliability_bins(rel_pred, rel_occ),
        over_reliability=reliability_bins(over_pred, over_occ),
        btts_reliability=reliability_bins(btts_pred, btts_occ),
        over_decomp=brier_decomposition(over_pred, over_occ),
        btts_decomp=brier_decomposition(btts_pred, btts_occ),
        over_pairs=list(zip(over_pred, over_occ, strict=True)),
        btts_pairs=list(zip(btts_pred, btts_occ, strict=True)),
    )
