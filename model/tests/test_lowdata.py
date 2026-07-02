"""Low-data calibration guard: RPS helper, gap logic, and a leak-free walk-forward smoke test."""

from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta

import pytest

from pitchodds.eval.lowdata import (
    GAP_LIMIT,
    CalibrationCheck,
    rps_1x2,
    walk_forward_calibration,
)
from pitchodds.model.dixon_coles import MatchResult
from pitchodds.model.national_prior import goal_baseline


def test_rps_1x2_perfect_and_worst():
    assert rps_1x2(1.0, 0.0, 0.0, "H") == pytest.approx(0.0)  # confident + correct
    assert rps_1x2(1.0, 0.0, 0.0, "A") == pytest.approx(1.0)  # confident + as wrong as possible
    # Uniform forecast on a home win: 0.5 * ((1/3-1)^2 + (2/3-1)^2) = 5/18.
    assert rps_1x2(1 / 3, 1 / 3, 1 / 3, "H") == pytest.approx(5 / 18)


def test_goal_baseline_matches_mean_per_side():
    m = [MatchResult(1, 2, 3, 1, datetime(2020, 1, 1, tzinfo=UTC))]  # 4 goals over 2 sides -> 2.0
    assert goal_baseline(m) == pytest.approx(math.log(2.0))


def test_calibration_check_gap_and_ok():
    close = CalibrationCheck(
        2000, 60, mean_p_over=0.60, actual_over=0.61, brier_over=0.2, rps_1x2=0.18
    )
    assert close.gap == pytest.approx(-0.01)
    assert close.ok
    broken = CalibrationCheck(
        2000, 60, mean_p_over=0.35, actual_over=0.61, brier_over=0.3, rps_1x2=0.2
    )
    assert broken.gap == pytest.approx(-0.26)
    assert not broken.ok  # a >GAP_LIMIT miss is exactly what the guard must catch


def _round_robin(n_teams: int, rounds: int) -> list[MatchResult]:
    """Deterministic double+ round-robin with a repeating high-scoring pattern (avg 2.6 goals)."""
    scores = [(2, 1), (1, 1), (3, 0), (0, 1), (2, 2)]
    day = 0
    out: list[MatchResult] = []
    for r in range(rounds):
        for i in range(1, n_teams + 1):
            for j in range(1, n_teams + 1):
                if i == j:
                    continue
                hg, ag = scores[(i + j + r) % len(scores)]
                out.append(
                    MatchResult(
                        i, j, hg, ag, datetime(2020, 1, 1, tzinfo=UTC) + timedelta(days=day)
                    )
                )
                day += 1
    return out


def test_walk_forward_runs_and_is_in_range():
    results = _round_robin(8, 2)  # 112 matches, plenty to score
    chk = walk_forward_calibration(2000, results, {}, neutral=True, prior_l2=6.0, coldstart_l2=3.0)
    assert chk is not None
    assert chk.n >= 25
    assert 0.0 <= chk.mean_p_over <= 1.0
    assert 0.0 <= chk.actual_over <= 1.0
    assert chk.gap == pytest.approx(chk.mean_p_over - chk.actual_over)
    # The baseline-anchored fit should track the data's Over rate, not collapse toward Under.
    assert abs(chk.gap) <= GAP_LIMIT


def test_walk_forward_none_when_too_few():
    # Only a handful of matches -> fewer than MIN_SCORED can be scored -> None.
    assert (
        walk_forward_calibration(
            2000, _round_robin(3, 1), {}, neutral=True, prior_l2=6.0, coldstart_l2=3.0
        )
        is None
    )
