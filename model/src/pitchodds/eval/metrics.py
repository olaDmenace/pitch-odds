"""Scoring metrics for probabilistic forecasts (HANDOVER.md §7). Lower is better for all.

Conventions
-----------
- 1X2 forecasts are ordered ``[home, draw, away]`` and the outcome is the index of the
  realised result (0=home, 1=draw, 2=away). RPS exploits that ordering.
- Binary markets (Over 2.5, BTTS) are passed as ``[p_event, 1 - p_event]`` with outcome
  index 0 when the event happened, so the same multi-class helpers apply.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np

_EPS = 1e-15


def rps(forecast: Sequence[float], outcome_index: int) -> float:
    """Ranked Probability Score for ordered categories (primary 1X2 metric).

    RPS = 1/(r-1) * sum_{i=1}^{r-1} (CDF_forecast_i - CDF_outcome_i)^2, which rewards
    putting probability mass *near* the true ordered outcome, not only exactly on it.
    Range [0, 1]; 0 is a perfect forecast.
    """
    r = len(forecast)
    cum_f = 0.0
    cum_o = 0.0
    total = 0.0
    for i in range(r - 1):
        cum_f += forecast[i]
        cum_o += 1.0 if i == outcome_index else 0.0
        total += (cum_f - cum_o) ** 2
    return total / (r - 1)


def brier(forecast: Sequence[float], outcome_index: int) -> float:
    """Multi-class Brier score: sum of squared errors over the one-hot outcome.
    For a binary market pass ``[p, 1 - p]``."""
    return float(
        sum((p - (1.0 if i == outcome_index else 0.0)) ** 2 for i, p in enumerate(forecast))
    )


def log_loss(forecast: Sequence[float], outcome_index: int) -> float:
    """Negative log-likelihood of the realised outcome, clamped away from 0/inf."""
    return -math.log(max(forecast[outcome_index], _EPS))


def reliability_bins(
    predicted: Sequence[float], occurred: Sequence[bool], n_bins: int = 10
) -> list[dict[str, float]]:
    """Bin a binary event's predicted probabilities and compare to observed frequency.

    Returns one entry per non-empty bin with the mean predicted probability, the observed
    frequency, and the count — the data behind a reliability diagram. A well-calibrated
    model has ``mean_predicted ~= observed`` in every bin.
    """
    preds = np.asarray(predicted, dtype=float)
    obs = np.asarray(occurred, dtype=float)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    bins: list[dict[str, float]] = []
    for b in range(n_bins):
        lo, hi = edges[b], edges[b + 1]
        # Include the right edge only in the final bin so 1.0 lands somewhere.
        mask = (preds >= lo) & (preds < hi) if b < n_bins - 1 else (preds >= lo) & (preds <= hi)
        count = int(mask.sum())
        if count == 0:
            continue
        bins.append(
            {
                "bin_lo": float(lo),
                "bin_hi": float(hi),
                "mean_predicted": float(preds[mask].mean()),
                "observed": float(obs[mask].mean()),
                "count": count,
            }
        )
    return bins
