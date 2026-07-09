"""Market odds -> implied probabilities -> implied expected goals, and the lambda-space blend.

The honesty contract says every market we show is a sum of cells of ONE exact-scoreline matrix.
A market blend therefore must not splice market probabilities onto our outputs; instead we invert
the market's de-vigged 1X2 + Over/Under-2.5 prices back into the expected-goals pair (lambda_home,
lambda_away) that best reproduces them under the same Dixon-Coles family, blend in lambda space
(lam = (1-w)*ours + w*market's), and rebuild the matrix. The matrix stays the single source of
every displayed number; the market only informs the scoring rates that generate it.

De-vigging uses the standard multiplicative method: implied = (1/odds) / sum(1/odds).
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.optimize import minimize

from .dixon_coles import derive_markets, score_matrix

# Inversion searches log-lambda in a generous but sane box (goals/side between ~0.15 and ~4.5).
_LOG_L_BOUNDS = ((-1.9, 1.5), (-1.9, 1.5))
# Dixon-Coles rho used when inverting. The market gives no low-score correlation signal, and the
# implied lambdas are insensitive to small rho, so a light typical value is used everywhere.
_INV_RHO = -0.05


def devig(*odds: float) -> tuple[float, ...]:
    """Multiplicative de-vig: decimal odds -> probabilities summing to 1."""
    if any(o is None or o <= 1.0 for o in odds):
        raise ValueError(f"invalid decimal odds: {odds}")
    raw = np.array([1.0 / o for o in odds])
    return tuple(raw / raw.sum())


@dataclass(frozen=True)
class MarketView:
    """The market's de-vigged read of one fixture."""

    p_home: float
    p_draw: float
    p_away: float
    p_over: float | None  # None when the totals market wasn't priced


def market_view(
    h: float, d: float, a: float, over: float | None = None, under: float | None = None
) -> MarketView:
    ph, pd_, pa = devig(h, d, a)
    p_over = devig(over, under)[0] if over and under else None
    return MarketView(ph, pd_, pa, p_over)


def implied_lambdas(view: MarketView, max_goals: int = 10) -> tuple[float, float]:
    """The (lambda_home, lambda_away) whose Dixon-Coles matrix best reproduces the market's
    de-vigged 1X2 (and totals when priced). Weighted least squares on the probability scale;
    the totals term pins the goal LEVEL while 1X2 pins the supremacy, so together they identify
    both lambdas well. Without totals the level leans on the 1X2 draw price (still identified:
    more draws <=> fewer goals)."""

    def loss(log_l: np.ndarray) -> float:
        lam, mu = float(np.exp(log_l[0])), float(np.exp(log_l[1]))
        mk = derive_markets(score_matrix(lam, mu, _INV_RHO, max_goals))
        err = (
            (mk["p_home"] - view.p_home) ** 2
            + (mk["p_draw"] - view.p_draw) ** 2
            + (mk["p_away"] - view.p_away) ** 2
        )
        if view.p_over is not None:
            err += (mk["p_over_25"] - view.p_over) ** 2
        return err

    best = None
    # Two starts guard against the (rare) local minimum when totals are missing.
    for x0 in (np.log([1.3, 1.1]), np.log([2.0, 0.8])):
        res = minimize(loss, x0, method="L-BFGS-B", bounds=_LOG_L_BOUNDS)
        if best is None or res.fun < best.fun:
            best = res
    return float(np.exp(best.x[0])), float(np.exp(best.x[1]))


def blend_lambdas(
    model_lh: float, model_la: float, market_lh: float, market_la: float, w: float
) -> tuple[float, float]:
    """lambda-space blend: w=0 is pure model, w=1 is pure market."""
    return (1 - w) * model_lh + w * market_lh, (1 - w) * model_la + w * market_la
