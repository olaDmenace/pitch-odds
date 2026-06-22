"""Measure the out-of-fold lift from Platt-recalibrating the O/U 2.5 and BTTS markets.

Run from model/:  uv run python scripts/evaluate_platt.py

READ-ONLY. For each competition we take the walk-forward out-of-fold (predicted, outcome) pairs,
split them chronologically, fit a per-competition Platt map on the earlier portion, and score the
raw model, the recalibrated model, and the base rate on the held-out tail. This is the honest test
of whether recalibration actually helps before any production wiring — fitting and scoring are on
disjoint, time-ordered data, so a lower recalibrated Brier is skill, not leakage.
"""

from __future__ import annotations

import logging

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.platt import recalibration_lift
from pitchodds.eval.runner import backtest_competition


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    db = make_client(Settings.from_env())
    comps = {c["id"]: c["name"] for c in db.table("competitions").select("id, name").execute().data}

    print(f"\n{'PLATT RECALIBRATION — out-of-fold lift on the held-out tail':^92}")
    print("=" * 92)
    print(f"{'competition':<26}{'market':<6}{'raw':>9}{'platt':>9}{'base':>9}{'gain':>9}  result")
    print("-" * 92)

    tallies = {"over": {"win": 0, "flip": 0, "n": 0}, "btts": {"win": 0, "flip": 0, "n": 0}}
    for cid in sorted(comps):
        res = backtest_competition(db, cid)
        if res is None:
            continue
        for key, name, pairs in (
            ("over", "O/U", res.over_pairs),
            ("btts", "BTTS", res.btts_pairs),
        ):
            lift = recalibration_lift(pairs)
            if lift is None:
                continue
            raw, platt, base = lift["brier_raw"], lift["brier_platt"], lift["brier_base"]
            improves = platt < raw - 1e-5
            beats_base = platt < base - 1e-5
            t = tallies[key]
            t["n"] += 1
            t["win"] += improves
            t["flip"] += beats_base and not (raw < base - 1e-5)
            tag = (
                "beats base" if beats_base else ("better, still < base" if improves else "no help")
            )
            print(
                f"{comps[cid][:25]:<26}{name:<6}{raw:>9.4f}{platt:>9.4f}{base:>9.4f}"
                f"{raw - platt:>+9.4f}  {tag}"
            )

    print("-" * 92)
    for key, name in (("over", "O/U"), ("btts", "BTTS")):
        t = tallies[key]
        print(
            f"{name}: recalibration improved Brier in {t['win']}/{t['n']} competitions; "
            f"newly beats base in {t['flip']}/{t['n']}."
        )
    print()


if __name__ == "__main__":
    main()
