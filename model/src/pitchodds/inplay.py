"""In-play probability re-adjustment.

Given the model's pre-match scoring rates (lambda_home/lambda_away from the Dixon-Coles fit),
the current score, and the estimated minute, the remaining-goals distribution is Poisson with
the rates scaled by the fraction of the match left. Summing the grid of possible remaining
scores conditioned on the current one gives live 1X2 probabilities.

This is an honest approximation, labelled as such in the UI: it keeps the pre-match rates
(no red-card/tempo adjustment) and skips the Dixon-Coles low-score correction for the
remainder, which only matters materially in the opening minutes.
"""

from __future__ import annotations

from math import exp

MAX_REMAINING_GOALS = 10
FULL_TIME_MINUTES = 90.0


def _poisson_pmf(lam: float, k: int) -> float:
    p = exp(-lam)
    for i in range(1, k + 1):
        p *= lam / i
    return p


def inplay_1x2(
    lambda_home: float,
    lambda_away: float,
    minute: float,
    home_goals: int,
    away_goals: int,
) -> tuple[float, float, float]:
    """Live (p_home, p_draw, p_away) conditioned on the current score at ``minute``."""
    remaining = max(0.0, (FULL_TIME_MINUTES - minute) / FULL_TIME_MINUTES)
    lh = lambda_home * remaining
    la = lambda_away * remaining

    p_home = p_draw = p_away = 0.0
    for i in range(MAX_REMAINING_GOALS + 1):
        pi = _poisson_pmf(lh, i)
        for j in range(MAX_REMAINING_GOALS + 1):
            p = pi * _poisson_pmf(la, j)
            total_home = home_goals + i
            total_away = away_goals + j
            if total_home > total_away:
                p_home += p
            elif total_home == total_away:
                p_draw += p
            else:
                p_away += p

    norm = p_home + p_draw + p_away
    return p_home / norm, p_draw / norm, p_away / norm


def estimate_minute(elapsed_minutes: float, status: str) -> int:
    """Estimated match minute from wall-clock elapsed time since kickoff.

    football-data's free tier doesn't expose the live minute, so this approximates it:
    half-time is pinned to 45', and past the ~60-minute wall-clock mark the 15-minute
    interval is subtracted. Capped at 90 (stoppage time counts as 90').
    """
    if status == "PAUSED":
        return 45
    minute = elapsed_minutes - 15.0 if elapsed_minutes > 60.0 else elapsed_minutes
    return int(max(0.0, min(FULL_TIME_MINUTES, minute)))
