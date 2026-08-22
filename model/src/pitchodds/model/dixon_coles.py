"""Dixon-Coles goal model, fit per competition (HANDOVER.md §6).

Goals are independent Poisson with a low-score dependency correction:

    home X ~ Poisson(lambda),  lambda = exp(attack_i + defense_j + home_adv)
    away Y ~ Poisson(mu),      mu     = exp(attack_j + defense_i)
    P(X=x, Y=y) = tau(x, y; lambda, mu, rho) * Poisson(x; lambda) * Poisson(y; mu)

Parameters (per competition): attack_k / defense_k per team, a scalar home advantage,
and the Dixon-Coles rho. attack is constrained to sum to zero for identifiability. The fit
maximises a recency-weighted log-likelihood, weight = exp(-xi * age_in_days), so recent
form dominates. All three markets are derived by summing cells of the exact-score matrix
(§6.4) — they are never modelled separately.

CORRECTNESS: the caller must pass only matches played strictly before the prediction date.
Fitting on same-or-future matches leaks the future and invalidates everything downstream
(HANDOVER.md §11) — this module trusts the caller for that and does not re-check it.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import numpy as np
from scipy.optimize import minimize
from scipy.stats import poisson

MODEL_VERSION = "dixon_coles_v1"
DEFAULT_MAX_GOALS = 10  # K in §6.4
# Time-decay xi (per day). ~half-life of one year; tuned properly in the Phase 2 backtest.
DEFAULT_XI = 0.0018

# Clip the linear predictor before exp() to keep lambda/mu finite during optimisation.
_LP_CLIP = (-10.0, 4.0)
_TAU_FLOOR = 1e-10  # tau can dip <=0 for extreme rho; floor it so log is finite


@dataclass(frozen=True)
class MatchResult:
    """A finished match used for fitting."""

    home_team_id: int
    away_team_id: int
    home_goals: int
    away_goals: int
    utc_date: datetime
    xg_home: float | None = None
    xg_away: float | None = None


@dataclass(frozen=True)
class Prediction:
    home_team_id: int
    away_team_id: int
    lambda_home: float
    lambda_away: float
    score_matrix: np.ndarray
    markets: dict[str, Any]


def tau(x: Any, y: Any, lam: Any, mu: Any, rho: float) -> Any:
    """Dixon-Coles low-score correction (§6.2). Scalar or numpy-array inputs."""
    x = np.asarray(x)
    y = np.asarray(y)
    result = np.ones(np.broadcast(x, y, lam, mu).shape)
    result = np.where((x == 0) & (y == 0), 1.0 - lam * mu * rho, result)
    result = np.where((x == 0) & (y == 1), 1.0 + lam * rho, result)
    result = np.where((x == 1) & (y == 0), 1.0 + mu * rho, result)
    result = np.where((x == 1) & (y == 1), 1.0 - rho, result)
    return result


def score_matrix(
    lam: float, mu: float, rho: float, max_goals: int = DEFAULT_MAX_GOALS
) -> np.ndarray:
    """Build the normalised (K+1)x(K+1) exact-score matrix M[x][y] = P(home=x, away=y)."""
    goals = np.arange(max_goals + 1)
    px = poisson.pmf(goals, lam)
    py = poisson.pmf(goals, mu)
    matrix = np.outer(px, py)  # independent-Poisson base, matrix[x, y]

    # Apply the tau correction to the four low-score cells.
    matrix[0, 0] *= 1.0 - lam * mu * rho
    matrix[0, 1] *= 1.0 + lam * rho
    matrix[1, 0] *= 1.0 + mu * rho
    matrix[1, 1] *= 1.0 - rho

    # The tau correction can drive a low-score cell slightly negative for extreme
    # lambda/rho (rare, e.g. cold-start tournament fits); floor at 0 so the result is a
    # valid distribution. Truncation at K also leaves the mass off 1; renormalise (§6.4.3).
    np.clip(matrix, 0.0, None, out=matrix)
    total = matrix.sum()
    return matrix / total if total > 0 else np.full_like(matrix, 1.0 / matrix.size)


def derive_markets(matrix: np.ndarray, top_n: int = 5) -> dict[str, Any]:
    """Derive all three markets + top scorelines by summing cells of the score matrix."""
    size = matrix.shape[0]
    x = np.arange(size)[:, None]
    y = np.arange(size)[None, :]

    p_home = float(matrix[x > y].sum())
    p_draw = float(np.trace(matrix))
    p_away = float(matrix[x < y].sum())

    p_over_25 = float(matrix[(x + y) >= 3].sum())
    p_btts_yes = float(matrix[1:, 1:].sum())

    flat_order = np.argsort(matrix, axis=None)[::-1][:top_n]
    top_scores = [
        {
            "home": int(i // size),
            "away": int(i % size),
            "prob": float(matrix.flat[i]),
        }
        for i in flat_order
    ]

    return {
        "p_home": p_home,
        "p_draw": p_draw,
        "p_away": p_away,
        "p_over_25": p_over_25,
        "p_under_25": 1.0 - p_over_25,
        "p_btts_yes": p_btts_yes,
        "p_btts_no": 1.0 - p_btts_yes,
        "top_scores": top_scores,
    }


class DixonColesModel:
    """A fitted Dixon-Coles model for one competition."""

    def __init__(
        self,
        team_ids: Sequence[int],
        attack: dict[int, float],
        defense: dict[int, float],
        home_adv: float,
        rho: float,
        xi: float,
        max_goals: int = DEFAULT_MAX_GOALS,
    ) -> None:
        self.team_ids = list(team_ids)
        self.attack = attack
        self.defense = defense
        self.home_adv = home_adv
        self.rho = rho
        self.xi = xi
        self.max_goals = max_goals
        # Debut fallback: a team with NO history in this competition (promoted clubs before
        # their first finished match) predicts as the league-average newcomer — attack 0 (the
        # sum-zero league mean) and the mean defence (the league's scoring level). This is the
        # newcomer ridge's zero-data limit, so debut predictions are consistent with n=1 ones.
        # Without it such fixtures were skipped entirely and simply vanished from the product
        # (2026-08-21: Arsenal vs Coventry unpredicted, invisible, unviewable).
        self._debut_defense = float(np.mean(list(defense.values()))) if defense else 0.0

    # --- fitting -----------------------------------------------------------------

    @classmethod
    def fit(
        cls,
        matches: Iterable[MatchResult],
        *,
        ref_date: datetime,
        xi: float = DEFAULT_XI,
        max_goals: int = DEFAULT_MAX_GOALS,
        l2: float = 0.0,
        prior: dict[int, tuple[float, float]] | None = None,
        neutral: bool = False,
        baseline: float = 0.0,
        newcomer_l2: float = 0.0,
    ) -> DixonColesModel:
        """Fit per-team attack/defense, home advantage, and rho by maximising the
        recency-weighted log-likelihood (§6.3) with L-BFGS-B.

        ``l2`` adds a ridge penalty on the team attack/defense coefficients (0 = none, the
        default used for league fitting). A small positive value shrinks small-sample
        extremes toward the average — important for cold-start tournament fits where a team
        with two big wins would otherwise get an absurd strength.

        ``prior`` (optional) maps team_id -> (attack_prior, defense_prior); when given, the ``l2``
        ridge shrinks each team toward its prior instead of toward zero. Used for data-starved
        national-team competitions, where the prior carries external strength (Elo) the few group
        games can't (see model/national_prior.py).

        ``neutral`` fixes home advantage at 0 during fitting (not just at prediction). For a
        neutral-venue competition the group-stage "home" label is only seeding, so a fitted
        home_adv is spurious — and since it's removed at prediction time, it silently drags
        predicted goals below what the data shows. Fit it out from the start.

        ``baseline`` sets the target the defence ridge shrinks the overall goal *level* toward
        (log goals per side). Without it the ridge pulls defence toward 0, i.e. exp(0)=1 goal/side
        regardless of the real scoring rate — which is what made tournament Over/Under predictions
        systematically too low. The ``prior`` only carries *relative* strength (mean-zero), so the
        level must be supplied separately; pass ``log(mean goals per side)`` from the fit
        matches.

        ``newcomer_l2`` adds a PER-TEAM ridge scaled by inverse effective sample size:
        penalty_k = newcomer_l2 / (1 + eff_k), where eff_k is the decay-weighted number of
        matches involving team k. A promoted club with one match (eff≈1) is shrunk hard toward
        the league average; an established club (eff≈30+) is shrunk negligibly. This is the
        league-newcomer guard: without it, MLE on one lost opener gives a team an attack rate
        of exp(-3) and the model claims 99%+ certainty against the market (observed 2026-08-16,
        ADO Den Haag / Marítimo — lambdas 0.007/0.063 from n=1). Shrinks toward the data's own
        goal level (weighted log mean goals per side), independent of ``baseline``."""
        matches = list(matches)
        if not matches:
            raise ValueError("Cannot fit Dixon-Coles on an empty match set")

        team_ids = sorted({m.home_team_id for m in matches} | {m.away_team_id for m in matches})
        index = {tid: k for k, tid in enumerate(team_ids)}
        n = len(team_ids)
        # Prior means aligned to team_ids. Centre the attack prior so it's compatible with the
        # sum-zero attack identifiability constraint. The defence prior defaults to ``baseline``
        # (the log goal-level target) for every team, so the ridge shrinks the overall scoring
        # level toward the data's rate rather than toward exp(0)=1; a per-team ``prior`` adds only
        # a mean-zero *relative* strength offset on top of that level.
        prior_attack = np.zeros(n)
        prior_defense = np.full(n, baseline)
        if prior:
            for tid, (pa, pd_) in prior.items():
                if tid in index:
                    prior_attack[index[tid]] = pa
                    prior_defense[index[tid]] = baseline + pd_
            prior_attack = prior_attack - prior_attack.mean()

        home_idx = np.array([index[m.home_team_id] for m in matches])
        away_idx = np.array([index[m.away_team_id] for m in matches])
        xg = np.array([m.home_goals for m in matches], dtype=float)
        yg = np.array([m.away_goals for m in matches], dtype=float)
        age_days = np.array([(ref_date - m.utc_date).total_seconds() / 86400.0 for m in matches])
        weights = np.exp(-xi * age_days)

        # League-newcomer guard: per-team ridge, strong where the data is thin, negligible
        # where it isn't. eff_k = decay-weighted matches involving team k; the shrink target
        # is the league-average team at the data's own scoring level.
        if newcomer_l2 > 0.0:
            eff = np.zeros(n)
            np.add.at(eff, home_idx, weights)
            np.add.at(eff, away_idx, weights)
            per_team_pen = newcomer_l2 / (1.0 + eff)
            goals_per_side = float((weights @ (xg + yg)) / (2.0 * weights.sum()))
            nc_defense_target = float(np.log(max(goals_per_side, 0.2)))
        else:
            per_team_pen = None
            nc_defense_target = 0.0

        def neg_log_likelihood(params: np.ndarray) -> float:
            attack = params[:n]
            attack = attack - attack.mean()  # enforce sum(attack) = 0 (identifiability)
            defense = params[n : 2 * n]
            home_adv = params[2 * n]
            rho = params[2 * n + 1]

            lam = np.exp(np.clip(attack[home_idx] + defense[away_idx] + home_adv, *_LP_CLIP))
            mu = np.exp(np.clip(attack[away_idx] + defense[home_idx], *_LP_CLIP))

            t = np.clip(tau(xg, yg, lam, mu, rho), _TAU_FLOOR, None)
            ll = weights * (np.log(t) + xg * np.log(lam) - lam + yg * np.log(mu) - mu)
            if l2:
                da = attack - prior_attack
                dd = defense - prior_defense
                penalty = l2 * float(da @ da + dd @ dd)
            else:
                penalty = 0.0
            if per_team_pen is not None:
                dd_nc = defense - nc_defense_target
                penalty += float(per_team_pen @ (attack * attack + dd_nc * dd_nc))
            return -float(ll.sum()) + penalty

        x0 = np.zeros(2 * n + 2)
        x0[2 * n] = 0.0 if neutral else 0.25  # home_adv init
        x0[2 * n + 1] = -0.05  # rho init
        # At a neutral venue there is no home advantage to learn: pin it to 0 (bound to a point)
        # so it can't absorb goal mass that then vanishes when predict() zeroes it.
        home_adv_bound = (0.0, 0.0) if neutral else (-1.0, 2.0)
        bounds = [(-3.0, 3.0)] * (2 * n) + [home_adv_bound, (-0.5, 0.5)]

        result = minimize(neg_log_likelihood, x0, method="L-BFGS-B", bounds=bounds)

        attack_arr = result.x[:n] - result.x[:n].mean()
        defense_arr = result.x[n : 2 * n]
        return cls(
            team_ids=team_ids,
            attack={tid: float(attack_arr[index[tid]]) for tid in team_ids},
            defense={tid: float(defense_arr[index[tid]]) for tid in team_ids},
            home_adv=float(result.x[2 * n]),
            rho=float(result.x[2 * n + 1]),
            xi=xi,
            max_goals=max_goals,
        )

    # --- prediction --------------------------------------------------------------

    def knows_team(self, team_id: int) -> bool:
        return team_id in self.attack

    def lambdas(
        self, home_team_id: int, away_team_id: int, *, neutral: bool = False
    ) -> tuple[float, float]:
        # At a neutral venue (e.g. World Cup / Euros) the "home" label is just seeding, so the
        # fitted home advantage must not apply — mirrors tournament._lam_mu's knockout handling.
        home_adv = 0.0 if neutral else self.home_adv
        # Clip the linear predictor exactly as fit() does: a degenerate fit sitting at the
        # coefficient bounds could otherwise produce exp(~8) ≈ 3000 expected goals, which
        # zeroes every score-matrix cell and silently degrades to the uniform fallback.
        ah = self.attack.get(home_team_id, 0.0)
        aa = self.attack.get(away_team_id, 0.0)
        dh = self.defense.get(home_team_id, self._debut_defense)
        da = self.defense.get(away_team_id, self._debut_defense)
        lam = np.exp(np.clip(ah + da + home_adv, *_LP_CLIP))
        mu = np.exp(np.clip(aa + dh, *_LP_CLIP))
        return float(lam), float(mu)

    def predict(self, home_team_id: int, away_team_id: int, *, neutral: bool = False) -> Prediction:
        lam, mu = self.lambdas(home_team_id, away_team_id, neutral=neutral)
        matrix = score_matrix(lam, mu, self.rho, self.max_goals)
        return Prediction(
            home_team_id=home_team_id,
            away_team_id=away_team_id,
            lambda_home=lam,
            lambda_away=mu,
            score_matrix=matrix,
            markets=derive_markets(matrix),
        )

    # --- persistence -------------------------------------------------------------

    def to_params(self) -> dict[str, Any]:
        """Serialise fitted parameters for the model_runs.params JSONB column."""
        return {
            "attack": {str(tid): v for tid, v in self.attack.items()},
            "defense": {str(tid): v for tid, v in self.defense.items()},
            "home_adv": self.home_adv,
            "rho": self.rho,
            "xi": self.xi,
            "max_goals": self.max_goals,
        }
