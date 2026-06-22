"""Platt (logistic) recalibration for binary market probabilities.

A two-parameter map ``p' = sigmoid(a * logit(p) + b)`` that corrects systematic over/under-
statement in a model's probabilities. It can only fix *calibration* (the reliability term of the
Brier score) — it is monotonic, so it never changes the ranking and cannot add resolution.

At our per-competition sample sizes (a few hundred matches) Platt's two parameters are far more
robust than non-parametric isotonic regression, which would overfit the calibration curve. The
fit is ridge-shrunk toward the identity (a=1, b=0) so an uninformative or tiny sample degrades to
"no change" rather than to noise. The caller is responsible for fitting strictly out-of-fold;
this module is pure math and holds no opinion about which data it sees.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

_EPS = 1e-6


def _logit(p: np.ndarray) -> np.ndarray:
    p = np.clip(p, _EPS, 1.0 - _EPS)
    return np.log(p / (1.0 - p))


@dataclass(frozen=True)
class PlattCalibrator:
    """``p' = sigmoid(a * logit(p) + b)``. The identity map is ``a=1, b=0``."""

    a: float
    b: float

    @classmethod
    def identity(cls) -> PlattCalibrator:
        return cls(1.0, 0.0)

    @classmethod
    def fit(
        cls,
        probs: Sequence[float],
        outcomes: Sequence[bool],
        *,
        min_samples: int = 50,
        prior_strength: float = 0.05,
        iters: int = 100,
    ) -> PlattCalibrator:
        """Fit by ridge-regularised logistic regression on ``logit(p)`` (Newton/IRLS).

        The ridge is a prior toward the identity (a=1, b=0) worth ``prior_strength * n`` pseudo-
        observations, so the map only departs from "no change" when the data clearly warrant it.
        This matters because the totals markets have little spread in ``logit(p)`` — without a real
        prior the slope is poorly identified and a chronological fit overfits badly out of fold.
        Degenerate inputs (too few samples or all-same outcomes) fall back to the identity."""
        y = np.asarray(outcomes, dtype=float)
        if y.size < min_samples or y.min() == y.max():
            return cls.identity()
        x = _logit(np.asarray(probs, dtype=float))
        reg = prior_strength * y.size

        a, b = 1.0, 0.0
        for _ in range(iters):
            z = a * x + b
            p = 1.0 / (1.0 + np.exp(-z))
            w = np.clip(p * (1.0 - p), 1e-9, None)
            # Gradient of NLL + (reg/2)((a-1)^2 + b^2).
            ga = float(np.sum((p - y) * x) + reg * (a - 1.0))
            gb = float(np.sum(p - y) + reg * b)
            # Hessian (positive definite via the ridge terms).
            haa = float(np.sum(w * x * x) + reg)
            hab = float(np.sum(w * x))
            hbb = float(np.sum(w) + reg)
            det = haa * hbb - hab * hab
            if abs(det) < 1e-12:
                break
            da = (hbb * ga - hab * gb) / det
            db = (-hab * ga + haa * gb) / det
            a -= da
            b -= db
            if abs(da) + abs(db) < 1e-9:
                break
        return cls(float(a), float(b))

    def apply(self, p: float) -> float:
        x = float(_logit(np.asarray([p], dtype=float))[0])
        return float(1.0 / (1.0 + np.exp(-(self.a * x + self.b))))


def recalibration_lift(
    pairs: Sequence[tuple[float, bool]],
    *,
    train_frac: float = 0.6,
    min_train: int = 80,
    min_test: int = 30,
) -> dict[str, float] | None:
    """Leak-free measurement of a Platt map's value via a chronological split.

    ``pairs`` is the out-of-fold ``(predicted_prob, outcome)`` sequence in time order. We fit the
    Platt map (and read the base rate) on the earliest ``train_frac`` only, then score the raw,
    recalibrated, and base-rate forecasts on the held-out tail. Returns Brier scores on that tail,
    or ``None`` if either side is too small to be meaningful.
    """
    n = len(pairs)
    cut = int(n * train_frac)
    train, test = pairs[:cut], pairs[cut:]
    if len(train) < min_train or len(test) < min_test:
        return None

    cal = PlattCalibrator.fit([p for p, _ in train], [o for _, o in train])
    base = sum(o for _, o in train) / len(train)  # base rate from TRAIN only
    raw = sum((p - o) ** 2 for p, o in test) / len(test)
    recal = sum((cal.apply(p) - o) ** 2 for p, o in test) / len(test)
    base_brier = sum((base - o) ** 2 for _, o in test) / len(test)
    return {
        "n_eval": float(len(test)),
        "brier_raw": raw,
        "brier_platt": recal,
        "brier_base": base_brier,
        "a": cal.a,
        "b": cal.b,
    }
