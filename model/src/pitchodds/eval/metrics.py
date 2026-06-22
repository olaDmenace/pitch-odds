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


def brier_decomposition(
    predicted: Sequence[float], occurred: Sequence[bool], n_bins: int = 10
) -> dict[str, float]:
    """Murphy decomposition of a binary Brier: ``brier = reliability - resolution + uncertainty``.

    - **reliability** (calibration error, lower better): mean squared gap between each bin's mean
      forecast and its observed frequency. A monotonic recalibration (Platt/isotonic) only ever
      reduces this term.
    - **resolution** (discrimination, higher better): how far the bins' observed frequencies sit
      from the overall base rate. This is *information*; recalibration cannot increase it.
    - **uncertainty**: base-rate variance ``p(1-p)`` — equals the base-rate forecast's Brier.

    So the model beats the base rate (Brier < uncertainty) iff ``resolution > reliability``, and the
    best any recalibration could do is ``uncertainty - resolution`` (driving reliability to 0).
    ``brier`` here is the binned reconstruction; the caller can compare it to the exact mean Brier.
    """
    preds = np.asarray(predicted, dtype=float)
    obs = np.asarray(occurred, dtype=float)
    n = preds.size
    if n == 0:
        return {"reliability": 0.0, "resolution": 0.0, "uncertainty": 0.0, "brier": 0.0, "n": 0}
    base = float(obs.mean())
    uncertainty = base * (1.0 - base)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    reliability = 0.0
    resolution = 0.0
    for b in range(n_bins):
        lo, hi = edges[b], edges[b + 1]
        mask = (preds >= lo) & (preds < hi) if b < n_bins - 1 else (preds >= lo) & (preds <= hi)
        nk = int(mask.sum())
        if nk == 0:
            continue
        fk = float(preds[mask].mean())
        ok = float(obs[mask].mean())
        reliability += nk * (fk - ok) ** 2
        resolution += nk * (ok - base) ** 2
    reliability /= n
    resolution /= n
    return {
        "reliability": reliability,
        "resolution": resolution,
        "uncertainty": uncertainty,
        "brier": reliability - resolution + uncertainty,
        "n": float(n),
    }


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
