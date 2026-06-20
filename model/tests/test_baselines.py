"""Base rates and outcome helpers."""

from __future__ import annotations

import math
from datetime import UTC, datetime

from pitchodds.eval.baselines import (
    BaseRates,
    is_btts,
    is_over_25,
    result_1x2_index,
)
from pitchodds.model.dixon_coles import MatchResult


def test_outcome_helpers():
    assert result_1x2_index(2, 0) == 0
    assert result_1x2_index(1, 1) == 1
    assert result_1x2_index(0, 3) == 2
    assert is_over_25(2, 1) and not is_over_25(1, 1)
    assert is_btts(1, 2) and not is_btts(2, 0)


def test_base_rates_from_matches():
    d = datetime(2026, 1, 1, tzinfo=UTC)
    matches = [
        MatchResult(1, 2, 2, 0, d),  # home, under, no btts
        MatchResult(1, 2, 1, 1, d),  # draw, under, btts
        MatchResult(1, 2, 0, 3, d),  # away, over, no btts
        MatchResult(1, 2, 2, 2, d),  # draw, over, btts
    ]
    r = BaseRates.from_matches(matches)
    assert math.isclose(r.p_home, 0.25)
    assert math.isclose(r.p_draw, 0.5)
    assert math.isclose(r.p_away, 0.25)
    assert math.isclose(r.p_over_25, 0.5)
    assert math.isclose(r.p_btts_yes, 0.5)
    assert math.isclose(sum(r.forecast_1x2), 1.0)
