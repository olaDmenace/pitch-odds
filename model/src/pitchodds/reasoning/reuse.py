"""Explanation reuse: decide when an existing explanation is still exactly accurate.

Every daily re-predict writes a fresh predictions row per match, and each new row needs an
explanation. But most days the fit barely moves (off-season leagues, no new results), so the
numbers a reader sees are identical — regenerating the text would spend Anthropic credit to say
the same thing. The rule: an old explanation may be carried forward iff every number it could
quote is unchanged AT DISPLAY PRECISION (whole-percent probabilities, one-decimal expected
goals). If anything the reader can see moved, generate fresh text.
"""

from __future__ import annotations

from collections.abc import Mapping

# The numeric fields an explanation can quote, and the site displays.
QUOTED_PROBS = ("p_home", "p_draw", "p_away", "p_over_25", "p_btts_yes")


def display_key(pred: Mapping[str, float]) -> tuple:
    """Every number the explanation could quote, at display precision. Two prediction rows with
    the same key are indistinguishable to a reader, so an explanation written for one is exactly
    as grounded for the other."""
    probs = tuple(round(pred[f] * 100) for f in QUOTED_PROBS)
    lambdas = (round(pred["lambda_home"], 1), round(pred["lambda_away"], 1))
    return probs + lambdas
