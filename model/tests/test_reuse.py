"""Explanation reuse: the display-precision key that decides carry-forward vs regenerate."""

from __future__ import annotations

from pitchodds.reasoning.reuse import display_key

_BASE = {
    "p_home": 0.412,
    "p_draw": 0.331,
    "p_away": 0.257,
    "p_over_25": 0.603,
    "p_btts_yes": 0.482,
    "lambda_home": 1.44,
    "lambda_away": 1.12,
}


def test_identical_rows_share_a_key():
    assert display_key(_BASE) == display_key(dict(_BASE))


def test_sub_display_precision_drift_still_reuses():
    # 41.2% -> 41.4% still displays as 41%; 1.44 -> 1.41 still displays as 1.4.
    drifted = {**_BASE, "p_home": 0.414, "lambda_home": 1.41}
    assert display_key(drifted) == display_key(_BASE)


def test_visible_probability_change_blocks_reuse():
    # 41.2% -> 42.6% displays as 43% — the old "41%" text would now contradict the page.
    assert display_key({**_BASE, "p_home": 0.426}) != display_key(_BASE)


def test_visible_lambda_change_blocks_reuse():
    # 1.44 -> 1.56 displays as 1.6 instead of 1.4.
    assert display_key({**_BASE, "lambda_home": 1.56}) != display_key(_BASE)


def test_any_quoted_market_participates():
    assert display_key({**_BASE, "p_btts_yes": 0.532}) != display_key(_BASE)
    assert display_key({**_BASE, "p_over_25": 0.548}) != display_key(_BASE)
