"""Walk-forward evidence for the league-newcomer guard (shipconfig.NEWCOMER_L2).

For every domestic-league match at matchday <= 3 (the early-season window), fit the shipped
configuration on all matches strictly before that match's date, with and without the
newcomer ridge, and score the 1X2 prediction. Leak-free by construction (strict <).

Run from model/:  uv run python scripts/experiment_newcomer.py
"""

from __future__ import annotations

import logging
from collections import defaultdict
from datetime import datetime

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.model.dixon_coles import DixonColesModel, MatchResult
from pitchodds.model.shipconfig import NEWCOMER_L2, fit_kwargs

logging.basicConfig(level=logging.WARNING)

LEAGUES = [2002, 2003, 2013, 2014, 2015, 2016, 2017, 2019, 2021]


def rps(p_home: float, p_draw: float, outcome: str) -> float:
    o_home = 1.0 if outcome == "home" else 0.0
    o_draw = 1.0 if outcome == "draw" else 0.0
    c1 = p_home - o_home
    c2 = c1 + p_draw - o_draw
    return 0.5 * (c1 * c1 + c2 * c2)


def main() -> None:
    db = make_client(Settings.from_env())
    grand: dict[str, list[float]] = defaultdict(list)
    degenerate: dict[str, int] = defaultdict(int)

    for comp in LEAGUES:
        rows = (
            db.table("matches")
            .select("home_team_id, away_team_id, home_goals, away_goals, utc_date, matchday")
            .eq("competition_id", comp)
            .eq("status", "FINISHED")
            .order("utc_date")
            .limit(3000)
            .execute()
            .data
        )
        finished = [r for r in rows if r["home_goals"] is not None]
        results = [
            MatchResult(
                r["home_team_id"],
                r["away_team_id"],
                r["home_goals"],
                r["away_goals"],
                datetime.fromisoformat(r["utc_date"].replace("Z", "+00:00")),
            )
            for r in finished
        ]
        # Early-season targets: matchday <= 3, with at least a season of prior history.
        targets = [
            (i, r)
            for i, r in enumerate(finished)
            if r.get("matchday") and r["matchday"] <= 3 and i > 200
        ]
        if not targets:
            continue

        # Group targets by date so each fit serves a whole matchday slice.
        by_date: dict[str, list[tuple[int, dict]]] = defaultdict(list)
        for i, r in enumerate(finished):
            if r.get("matchday") and r["matchday"] <= 3 and i > 200:
                by_date[r["utc_date"][:10]].append((i, r))

        n_scored = 0
        for _day, day_targets in sorted(by_date.items()):
            first_idx = min(i for i, _ in day_targets)
            train = results[:first_idx]
            if len(train) < 200:
                continue
            ref = results[first_idx].utc_date
            base_kw = fit_kwargs(comp, train, {})
            for label, nc in (("plain", 0.0), ("guarded", NEWCOMER_L2)):
                kw = dict(base_kw)
                kw["newcomer_l2"] = nc
                model = DixonColesModel.fit(train, ref_date=ref, **kw)
                for _, r in day_targets:
                    h, a = r["home_team_id"], r["away_team_id"]
                    if not (model.knows_team(h) and model.knows_team(a)):
                        continue
                    pred = model.predict(h, a)
                    mk = pred.markets
                    outcome = (
                        "home"
                        if r["home_goals"] > r["away_goals"]
                        else "away" if r["home_goals"] < r["away_goals"] else "draw"
                    )
                    grand[label].append(rps(mk["p_home"], mk["p_draw"], outcome))
                    top = max(
                        mk["p_home"],
                        mk["p_draw"],
                        mk["p_away"],
                        mk["p_over_25"],
                        mk["p_under_25"],
                        mk["p_btts_yes"],
                        mk["p_btts_no"],
                    )
                    if top >= 0.95:
                        degenerate[label] += 1
                    if label == "plain":
                        n_scored += 1
        print(f"comp {comp}: scored {n_scored} early-season matches")

    for label in ("plain", "guarded"):
        xs = grand[label]
        if xs:
            print(
                f"{label:8s}: n={len(xs)}  RPS={sum(xs) / len(xs):.4f}  "
                f"degenerate(>=95% any market)={degenerate[label]}"
            )


if __name__ == "__main__":
    main()
