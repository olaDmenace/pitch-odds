"""External strength prior for data-starved national-team competitions (World Cup, Euros).

A per-competition model trained on a couple of group games per team can't tell an elite squad
from a minnow, so it defaults to near-uniform "too close to call". We fix that by shrinking the
cold-start fit toward an EXTERNAL prior: World Football Elo (model/data/national_ratings.csv).

A team's Elo becomes a net-strength offset ``r = (elo - ELO_REF) / ELO_SCALE``, split evenly into
an attack prior (+) and a defence prior (-) — strong teams score more and concede less. We centre
``r`` across the fitted teams so it stays compatible with the model's sum-zero attack convention.
Teams without an Elo sit at ``r = 0`` (the reference), i.e. they keep the old shrink-to-average
behaviour rather than getting an invented rating.
"""

from __future__ import annotations

import csv
import math
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Protocol

# Tunables. ELO_REF is a typical tournament team's Elo (the default for unrated sides). ELO_SCALE
# is Elo points per unit of model log-goal supremacy: net_h - net_a = (elo_h - elo_a)/ELO_SCALE.
# ATTACK_SHARE splits net strength between scoring more and conceding less. Calibrated (with the
# PRIOR_L2 shrinkage in run_predict) so a ~140-Elo gap makes the stronger side a clear favourite,
# e.g. France (2090) over Norway (1951) ~0.40/0.34/0.25, while two unrated minnows stay ~even.
ELO_REF = 1750.0
ELO_SCALE = 400.0
ATTACK_SHARE = 0.5

# Ridge strength when shrinking a cold-start fit toward this prior. With ~2 group games per team we
# lean harder on the prior than on the noisy results, but not so hard that real form is ignored.
# Shared by run_predict (per-match) and run_tournament (bracket sim) so they stay consistent.
PRIOR_L2 = 6.0

# Competitions played at neutral venues (FIFA World Cup, UEFA Euros): the group-stage "home" label
# is only seeding, so no home advantage is fit or applied, and the goal-level baseline is anchored
# to the data. Shared by run_predict, run_tournament and the calibration guard so they agree.
NEUTRAL_VENUE_COMPETITIONS = frozenset({2000, 2018})


class _Scored(Protocol):
    home_goals: int
    away_goals: int


def goal_baseline(matches: Sequence[_Scored]) -> float:
    """log(mean goals per side) over ``matches`` — the target the defence ridge shrinks the overall
    goal *level* toward (see ``DixonColesModel.fit``'s ``baseline``). Without it the ridge pulls the
    level toward exp(0)=1 goal/side regardless of the real scoring rate, which made tournament
    Over/Under predictions systematically too low. Leak-free when ``matches`` are past matches only.
    """
    total = sum(m.home_goals + m.away_goals for m in matches)
    return math.log(max(0.35, total / (2 * len(matches))))


def load_ratings(path: str | Path) -> dict[int, float]:
    """Load {team_id: elo} from the checked-in national_ratings.csv (empty if absent)."""
    p = Path(path)
    if not p.exists():
        return {}
    out: dict[int, float] = {}
    with open(p, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            out[int(row["football_data_id"])] = float(row["elo"])
    return out


def build_prior(
    ratings: Mapping[int, float], team_ids: Sequence[int]
) -> dict[int, tuple[float, float]]:
    """{team_id: (attack_prior, defence_prior)} for the fit, centred over ``team_ids``.

    Returns an empty dict when no fitted team has a rating (so the caller falls back to the plain
    shrink-to-zero cold-start ridge).
    """
    if not team_ids or not any(t in ratings for t in team_ids):
        return {}
    r = {t: (ratings.get(t, ELO_REF) - ELO_REF) / ELO_SCALE for t in team_ids}
    mean_r = sum(r.values()) / len(r)
    return {t: (ATTACK_SHARE * (r[t] - mean_r), -ATTACK_SHARE * (r[t] - mean_r)) for t in team_ids}
