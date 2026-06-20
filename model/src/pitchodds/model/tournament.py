"""Monte Carlo tournament simulator: group stage + single-elimination knockout.

PRAGMATIC AND APPROXIMATE BY DESIGN (honesty contract). Built on the per-competition
Dixon-Coles model:

- Teams with no fitted history default to the competition-average strength (attack =
  defense = 0). For a just-started tournament this makes most teams near-average, so the
  odds are close to uniform — flagged low-confidence in the UI, never sold as confident.
- football-data does not encode the knockout bracket wiring (knockout fixtures carry TBD
  teams), so the bracket is drawn at random among the qualifiers each simulation. Title
  odds are fairly robust to the exact pairing; specific matchup paths are not modelled.
- Knockout draws (after 90') are resolved as a strength-weighted coin flip (penalties).

Group qualification follows the data's own shape: top two per group advance, plus the best
third-placed teams needed to fill the first knockout round (e.g. the 48-team World Cup:
24 group winners/runners-up + 8 best thirds = 32). Output per team: p_advance (reach the
knockout), p_final, p_winner.
"""

from __future__ import annotations

import math
from collections import Counter, defaultdict
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from .dixon_coles import DixonColesModel, score_matrix

# Knockout stages from football-data, ordered earliest -> latest.
KNOCKOUT_ORDER = ["LAST_64", "LAST_32", "LAST_16", "QUARTER_FINALS", "SEMI_FINALS", "FINAL"]


def _lam_mu(
    model: DixonColesModel, home_id: int, away_id: int, *, neutral: bool
) -> tuple[float, float]:
    a, d = model.attack, model.defense
    home_adv = 0.0 if neutral else model.home_adv
    lam = math.exp(a.get(home_id, 0.0) + d.get(away_id, 0.0) + home_adv)
    mu = math.exp(a.get(away_id, 0.0) + d.get(home_id, 0.0))
    return lam, mu


def advance_prob(p_home: float, p_draw: float, p_away: float) -> float:
    """P(home advances) in a knockout tie: a regulation win, plus the draw resolved as a
    strength-weighted coin flip (penalties)."""
    denom = p_home + p_away
    if denom <= 0:
        return 0.5
    return p_home + p_draw * p_home / denom


def _award(table: dict[int, list[int]], h: int, a: int, hg: int, ag: int) -> None:
    """Update a {team: [points, goal_diff, goals_for]} table with one result."""
    th, ta = table[h], table[a]
    th[2] += hg
    ta[2] += ag
    th[1] += hg - ag
    ta[1] += ag - hg
    if hg > ag:
        th[0] += 3
    elif hg < ag:
        ta[0] += 3
    else:
        th[0] += 1
        ta[0] += 1


def simulate_tournament(
    matches: Sequence[Mapping[str, Any]],
    model: DixonColesModel,
    *,
    n_sims: int = 10000,
    seed: int = 0,
) -> dict[int, dict[str, float]]:
    """Simulate the rest of a group+knockout tournament. Returns per-team advancement,
    finalist, and title probabilities. Raises ValueError if ``matches`` isn't such a
    tournament (no groups or no knockout stage)."""
    rng = np.random.default_rng(seed)
    K = model.max_goals + 1

    groups: dict[str, list[int]] = defaultdict(list)
    finished_group: list[tuple[int, int, int, int]] = []  # (home, away, hg, ag)
    remaining_group: list[tuple[int, int]] = []  # (home, away)
    for m in matches:
        if m.get("stage") != "GROUP_STAGE":
            continue
        g, h, a = m.get("group_name"), m.get("home_team_id"), m.get("away_team_id")
        if not g or h is None or a is None:
            continue
        for t in (h, a):
            if t not in groups[g]:
                groups[g].append(t)
        if m.get("status") == "FINISHED" and m.get("home_goals") is not None:
            finished_group.append((h, a, m["home_goals"], m["away_goals"]))
        else:
            remaining_group.append((h, a))

    stage_counts = Counter(m.get("stage") for m in matches)
    earliest_ko = next((s for s in KNOCKOUT_ORDER if stage_counts.get(s)), None)
    knockout_slots = 2 * stage_counts.get(earliest_ko, 0) if earliest_ko else 0
    n_groups = len(groups)
    if n_groups == 0 or knockout_slots == 0:
        raise ValueError("matches are not a group + knockout tournament")
    thirds_needed = max(0, knockout_slots - 2 * n_groups)
    participants = sorted({t for ts in groups.values() for t in ts})

    # Precompute the score distribution for each remaining group match (fixed matchups).
    grp_pmf = [
        (
            h,
            a,
            score_matrix(*_lam_mu(model, h, a, neutral=False), model.rho, model.max_goals).ravel(),
        )
        for (h, a) in remaining_group
    ]

    # Neutral win/draw/loss for knockout ties, cached per ordered pair.
    wdl_cache: dict[tuple[int, int], tuple[float, float, float]] = {}

    def wdl(h: int, a: int) -> tuple[float, float, float]:
        key = (h, a)
        cached = wdl_cache.get(key)
        if cached is None:
            mtx = score_matrix(*_lam_mu(model, h, a, neutral=True), model.rho, model.max_goals)
            x = np.arange(mtx.shape[0])[:, None]
            y = np.arange(mtx.shape[0])[None, :]
            cached = (float(mtx[x > y].sum()), float(np.trace(mtx)), float(mtx[x < y].sum()))
            wdl_cache[key] = cached
        return cached

    # Base group standings from finished matches (constant across sims).
    base: dict[int, list[int]] = defaultdict(lambda: [0, 0, 0])
    for h, a, hg, ag in finished_group:
        _award(base, h, a, hg, ag)

    adv: dict[int, int] = defaultdict(int)
    fin: dict[int, int] = defaultdict(int)
    win: dict[int, int] = defaultdict(int)

    for _ in range(n_sims):
        pts: dict[int, list[int]] = defaultdict(lambda: [0, 0, 0])
        for t in participants:
            pts[t] = base[t].copy() if t in base else [0, 0, 0]

        for h, a, pmf in grp_pmf:
            idx = rng.choice(pmf.size, p=pmf)
            _award(pts, h, a, idx // K, idx % K)

        qualifiers: list[int] = []
        thirds: list[int] = []
        for teams in groups.values():
            ranked = sorted(
                teams, key=lambda t: (pts[t][0], pts[t][1], pts[t][2], rng.random()), reverse=True
            )
            qualifiers.extend(ranked[:2])
            if len(ranked) >= 3:
                thirds.append(ranked[2])
        if thirds_needed > 0:
            thirds.sort(key=lambda t: (pts[t][0], pts[t][1], pts[t][2], rng.random()), reverse=True)
            qualifiers.extend(thirds[:thirds_needed])
        for t in qualifiers:
            adv[t] += 1

        bracket = qualifiers[:]
        rng.shuffle(bracket)
        while len(bracket) > 1:
            if len(bracket) == 2:
                for t in bracket:
                    fin[t] += 1
            nxt: list[int] = []
            for i in range(0, len(bracket), 2):
                if i + 1 >= len(bracket):
                    nxt.append(bracket[i])  # odd bracket -> bye
                    continue
                h, a = bracket[i], bracket[i + 1]
                ph, pd, pa = wdl(h, a)
                nxt.append(h if rng.random() < advance_prob(ph, pd, pa) else a)
            bracket = nxt
        if bracket:
            win[bracket[0]] += 1

    return {
        t: {
            "p_advance": adv[t] / n_sims,
            "p_final": fin[t] / n_sims,
            "p_winner": win[t] / n_sims,
        }
        for t in participants
    }
