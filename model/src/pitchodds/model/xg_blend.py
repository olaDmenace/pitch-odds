"""Goals<->xG blend scoreline model -- the xG experiment arm.

Strengths are estimated from a per-match blended target ``t = w*xG + (1-w)*goals`` (a match with
no xG contributes its goals, so it never biases the blend). At ``w=0`` we DELEGATE to
DixonColesModel so the control is reproduced exactly. For ``w>0`` we fit attack/defence/home
advantage on the continuous blended targets by the same recency-weighted Poisson likelihood
(``t*log lam - lam`` is valid for continuous t), then fit the Dixon-Coles rho on the ACTUAL integer
goals with the strengths held fixed (the low-score correction must reflect real scorelines). All
markets are still summed from the exact-score matrix. See spec:
docs/superpowers/specs/2026-06-24-xg-features-design.md.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from datetime import datetime
from typing import Any

import numpy as np
from scipy.optimize import minimize, minimize_scalar

from .dixon_coles import (
    _LP_CLIP,
    DEFAULT_MAX_GOALS,
    DEFAULT_XI,
    DixonColesModel,
    MatchResult,
    Prediction,
    derive_markets,
    score_matrix,
    tau,
)


def _blended_targets(matches: Sequence[MatchResult], w: float) -> tuple[np.ndarray, np.ndarray]:
    """Per-match (home, away) targets: w*xG + (1-w)*goals, falling back to goals when xG is None."""
    th = np.empty(len(matches))
    ta = np.empty(len(matches))
    for i, m in enumerate(matches):
        if m.xg_home is None or m.xg_away is None:
            th[i], ta[i] = m.home_goals, m.away_goals
        else:
            th[i] = w * m.xg_home + (1 - w) * m.home_goals
            ta[i] = w * m.xg_away + (1 - w) * m.away_goals
    return th, ta


class XgBlendModel:
    """A fitted goals<->xG blend model for one competition (satisfies ScorelineModel)."""

    def __init__(
        self,
        attack: dict[int, float],
        defense: dict[int, float],
        home_adv: float,
        rho: float,
        xi: float,
        max_goals: int = DEFAULT_MAX_GOALS,
        w: float = 1.0,
    ) -> None:
        self.attack = attack
        self.defense = defense
        self.home_adv = home_adv
        self.rho = rho
        self.xi = xi
        self.max_goals = max_goals
        self.w = w
        self.team_ids = sorted(attack)
        # Debut fallback — league-average newcomer for teams with no history here (see
        # DixonColesModel: the newcomer ridge's zero-data limit).
        self._debut_defense = float(np.mean(list(defense.values()))) if defense else 0.0

    @classmethod
    def fit(
        cls,
        matches: Iterable[MatchResult],
        *,
        ref_date: datetime,
        xi: float = DEFAULT_XI,
        max_goals: int = DEFAULT_MAX_GOALS,
        l2: float = 0.0,
        w: float = 0.0,
        newcomer_l2: float = 0.0,
    ) -> Any:
        matches = list(matches)
        if w <= 0.0:
            return DixonColesModel.fit(
                matches,
                ref_date=ref_date,
                xi=xi,
                max_goals=max_goals,
                l2=l2,
                newcomer_l2=newcomer_l2,
            )

        team_ids = sorted({m.home_team_id for m in matches} | {m.away_team_id for m in matches})
        index = {tid: k for k, tid in enumerate(team_ids)}
        n = len(team_ids)
        home_idx = np.array([index[m.home_team_id] for m in matches])
        away_idx = np.array([index[m.away_team_id] for m in matches])
        th, ta = _blended_targets(matches, w)
        xg_int = np.array([m.home_goals for m in matches], dtype=float)  # real goals for rho
        yg_int = np.array([m.away_goals for m in matches], dtype=float)
        age = np.array([(ref_date - m.utc_date).total_seconds() / 86400.0 for m in matches])
        weights = np.exp(-xi * age)

        # League-newcomer guard, mirroring DixonColesModel.fit: per-team ridge scaled by
        # 1/(1+effective matches), shrinking thin-sample teams toward the league average at
        # the blended targets' own goal level. This path is what ships for leagues, so the
        # guard must live here too (2026-08-16: n=1 promoted clubs -> lambda 0.007).
        if newcomer_l2 > 0.0:
            eff = np.zeros(n)
            np.add.at(eff, home_idx, weights)
            np.add.at(eff, away_idx, weights)
            per_team_pen = newcomer_l2 / (1.0 + eff)
            goals_per_side = float((weights @ (th + ta)) / (2.0 * weights.sum()))
            nc_defense_target = float(np.log(max(goals_per_side, 0.2)))
        else:
            per_team_pen = None
            nc_defense_target = 0.0

        def neg_ll(params: np.ndarray) -> float:
            attack = params[:n] - params[:n].mean()
            defense = params[n : 2 * n]
            home_adv = params[2 * n]
            lam = np.exp(np.clip(attack[home_idx] + defense[away_idx] + home_adv, *_LP_CLIP))
            mu = np.exp(np.clip(attack[away_idx] + defense[home_idx], *_LP_CLIP))
            # Poisson log-lik on continuous blended targets (no tau here).
            ll = weights * (th * np.log(lam) - lam + ta * np.log(mu) - mu)
            penalty = l2 * float(attack @ attack + defense @ defense) if l2 else 0.0
            if per_team_pen is not None:
                dd_nc = defense - nc_defense_target
                penalty += float(per_team_pen @ (attack * attack + dd_nc * dd_nc))
            return -float(ll.sum()) + penalty

        x0 = np.zeros(2 * n + 1)
        x0[2 * n] = 0.25
        bounds = [(-3.0, 3.0)] * (2 * n) + [(-1.0, 2.0)]
        res = minimize(neg_ll, x0, method="L-BFGS-B", bounds=bounds)
        attack_arr = res.x[:n] - res.x[:n].mean()
        defense_arr = res.x[n : 2 * n]
        home_adv = float(res.x[2 * n])
        attack = {tid: float(attack_arr[index[tid]]) for tid in team_ids}
        defense = {tid: float(defense_arr[index[tid]]) for tid in team_ids}

        # Fit rho on ACTUAL integer goals with strengths fixed (1-D MLE, like bivariate_poisson).
        lam_g = np.exp(
            np.clip(
                np.array(
                    [attack[m.home_team_id] + defense[m.away_team_id] + home_adv for m in matches]
                ),
                *_LP_CLIP,
            )
        )
        mu_g = np.exp(
            np.clip(
                np.array([attack[m.away_team_id] + defense[m.home_team_id] for m in matches]),
                *_LP_CLIP,
            )
        )

        def neg_ll_rho(rho: float) -> float:
            t = np.clip(tau(xg_int, yg_int, lam_g, mu_g, rho), 1e-10, None)
            return -float((weights * np.log(t)).sum())

        rho = float(minimize_scalar(neg_ll_rho, bounds=(-0.5, 0.5), method="bounded").x)
        return cls(attack, defense, home_adv, rho, xi, max_goals, w=w)

    def knows_team(self, team_id: int) -> bool:
        return team_id in self.attack

    def lambdas(
        self, home_team_id: int, away_team_id: int, *, neutral: bool = False
    ) -> tuple[float, float]:
        # Neutral venue (World Cup / Euros): drop the home advantage — see DixonColesModel.lambdas.
        home_adv = 0.0 if neutral else self.home_adv
        # Clip like fit() so a degenerate fit can't silently produce a uniform score matrix.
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
        return Prediction(home_team_id, away_team_id, lam, mu, matrix, derive_markets(matrix))

    def to_params(self) -> dict[str, Any]:
        return {
            "attack": {str(t): v for t, v in self.attack.items()},
            "defense": {str(t): v for t, v in self.defense.items()},
            "home_adv": self.home_adv,
            "rho": self.rho,
            "xi": self.xi,
            "max_goals": self.max_goals,
            "blend_w": self.w,
        }


def make_xg_blend_fitter(w: float, xi: float | None = None) -> Any:
    """Return a ScorelineFitter bound to blend weight ``w`` (for walk_forward / backtest).

    ``xi`` (optional) pins the recency decay to the shipped per-competition value so the gate
    evaluates the same configuration run_predict ships; None keeps the caller-supplied value."""
    xi_override = xi

    def fitter(
        matches: Iterable[MatchResult],
        *,
        ref_date: datetime,
        xi: float = DEFAULT_XI,
        max_goals: int = DEFAULT_MAX_GOALS,
    ) -> Any:
        effective_xi = xi_override if xi_override is not None else xi
        return XgBlendModel.fit(
            matches, ref_date=ref_date, xi=effective_xi, max_goals=max_goals, w=w
        )

    return fitter
