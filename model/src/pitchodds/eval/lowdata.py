"""Calibration guard for competitions the main walk-forward gate skips (tournaments / low data).

``run_backtest`` needs ~230 matches of history before it can score a competition, so neutral-venue
tournaments (World Cup / Euros, ~50-90 matches) are never evaluated. That blind spot is exactly how
a large Over/Under miscalibration once hid: the model predicted ~2.0 goals when the games averaged
~3.1 and nobody's gate noticed. This runs a *leak-free* walk-forward with a small warmup — fitting
each match on strictly-earlier games exactly as ``run_predict`` does for these comps (neutral home
advantage, empirical goal-level baseline, Elo prior) — and reports how far predicted Over-2.5 sits
from what actually happened. A large gap fails the gate.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from ..model.dixon_coles import DixonColesModel, MatchResult
from ..model.national_prior import build_prior, goal_baseline

# Below this the walk-forward has too few scored matches to say anything; report as skipped.
MIN_SCORED = 25
# How much history a fit needs before we trust it enough to score the next match.
DEFAULT_MIN_PAST = 20
# |predicted Over rate - actual Over rate| above this is gross miscalibration — fail the gate. Set
# well above the noise of a ~50-match sample (the fixed model sits ~0.03) but below the bug (~0.26).
GAP_LIMIT = 0.12


@dataclass(frozen=True)
class CalibrationCheck:
    competition_id: int
    n: int
    mean_p_over: float
    actual_over: float
    brier_over: float
    rps_1x2: float

    @property
    def gap(self) -> float:
        """Predicted minus actual Over-2.5 rate. ~0 is calibrated; large |gap| is the bug."""
        return self.mean_p_over - self.actual_over

    @property
    def ok(self) -> bool:
        return abs(self.gap) <= GAP_LIMIT


def rps_1x2(p_home: float, p_draw: float, p_away: float, outcome: str) -> float:
    """RPS for one 1X2 forecast; ``outcome`` in {'H','D','A'}. Lower is better."""
    obs = {"H": (1, 0, 0), "D": (0, 1, 0), "A": (0, 0, 1)}[outcome]
    cum_pred = (p_home, p_home + p_draw)
    cum_obs = (obs[0], obs[0] + obs[1])
    return 0.5 * ((cum_pred[0] - cum_obs[0]) ** 2 + (cum_pred[1] - cum_obs[1]) ** 2)


def walk_forward_calibration(
    competition_id: int,
    results: Sequence[MatchResult],
    ratings: Mapping[int, float],
    *,
    neutral: bool,
    prior_l2: float,
    coldstart_l2: float,
    min_past: int = DEFAULT_MIN_PAST,
) -> CalibrationCheck | None:
    """Walk the competition in date order; for each match fit only on strictly-earlier games and
    score the prediction. ``None`` if fewer than ``MIN_SCORED`` matches could be scored."""
    ordered = sorted(results, key=lambda m: m.utc_date)
    n = 0
    sum_p_over = actual_over = brier = rps = 0.0
    for cur in ordered:
        past = [m for m in ordered if m.utc_date < cur.utc_date]
        if len(past) < min_past:
            continue
        team_ids = sorted({m.home_team_id for m in past} | {m.away_team_id for m in past})
        if cur.home_team_id not in team_ids or cur.away_team_id not in team_ids:
            continue  # a team with no prior history — run_predict skips these too
        prior = build_prior(ratings, team_ids)
        l2 = prior_l2 if prior else coldstart_l2
        model = DixonColesModel.fit(
            past,
            ref_date=cur.utc_date,
            l2=l2,
            prior=prior or None,
            neutral=neutral,
            baseline=goal_baseline(past),
        )
        mk = model.predict(cur.home_team_id, cur.away_team_id, neutral=neutral).markets
        is_over = 1.0 if (cur.home_goals + cur.away_goals) >= 3 else 0.0
        outcome = (
            "H"
            if cur.home_goals > cur.away_goals
            else "A" if cur.home_goals < cur.away_goals else "D"
        )
        n += 1
        sum_p_over += mk["p_over_25"]
        actual_over += is_over
        brier += (mk["p_over_25"] - is_over) ** 2
        rps += rps_1x2(mk["p_home"], mk["p_draw"], mk["p_away"], outcome)

    if n < MIN_SCORED:
        return None
    return CalibrationCheck(
        competition_id=competition_id,
        n=n,
        mean_p_over=sum_p_over / n,
        actual_over=actual_over / n,
        brier_over=brier / n,
        rps_1x2=rps / n,
    )
