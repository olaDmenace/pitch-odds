"""Walk-forward backtest: warmup/leakage behaviour and model-vs-baseline on clean signal."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from pitchodds.eval.backtest import walk_forward
from pitchodds.model.dixon_coles import MatchResult

# Four teams, A > B > C > D, with consistent home-edged scorelines.
_CYCLE = [
    (1, 2, 2, 0),
    (2, 1, 1, 1),
    (1, 3, 3, 0),
    (3, 1, 0, 2),
    (1, 4, 3, 0),
    (4, 1, 0, 3),
    (2, 3, 2, 1),
    (3, 2, 1, 1),
    (2, 4, 2, 0),
    (4, 2, 0, 1),
    (3, 4, 1, 0),
    (4, 3, 1, 1),
]


def _league(cycles: int = 8) -> list[MatchResult]:
    start = datetime(2025, 1, 1, tzinfo=UTC)
    matches = []
    day = 0
    for _ in range(cycles):
        for home, away, hg, ag in _CYCLE:
            matches.append(MatchResult(home, away, hg, ag, start + timedelta(days=day)))
            day += 1  # one fixture per day -> singleton date-groups
    return matches


def test_no_evaluation_before_warmup_is_reached():
    # Warmup larger than the dataset -> nothing is ever evaluated.
    matches = _league(cycles=2)
    result = walk_forward(matches, warmup_matches=10_000)
    assert result.n_test_matches == 0


def test_min_test_date_in_future_yields_no_test_matches():
    matches = _league(cycles=4)
    future = datetime(2030, 1, 1, tzinfo=UTC)
    result = walk_forward(matches, warmup_matches=10, min_test_date=future)
    assert result.n_test_matches == 0


def test_model_beats_baselines_on_clean_signal():
    matches = _league(cycles=8)  # 96 matches
    result = walk_forward(matches, warmup_matches=24, refit_every=1)
    assert result.n_test_matches > 0
    # With a strong, learnable structure the model must beat both naive baselines on RPS.
    assert result.beats_base_rate
    assert result.beats_always_home
    # And produce calibration data for the home-win event.
    assert result.reliability_home
