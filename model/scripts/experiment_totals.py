"""Goal-totals experiment (Phase 4): run every candidate scoreline model through the same leak-free
walk-forward and compare on the markets that matter.

Run from model/:  uv run python scripts/experiment_totals.py

READ-ONLY. For each competition and each arm (Dixon-Coles control, bivariate-Poisson, negative-
binomial) we backtest out-of-fold and read: competition-weighted 1X2 RPS, and how many competitions
each arm beats the base rate on O/U 2.5 and BTTS (Brier). Those are exactly the numbers the
pre-registered decision rule (spec §6) reads: ship an arm only if it beats base on O/U AND BTTS in a
majority of competitions, without regressing 1X2 RPS (> +0.002 vs Dixon-Coles).
"""

from __future__ import annotations

import logging

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.backtest import BacktestResult
from pitchodds.eval.runner import backtest_competition
from pitchodds.model.bivariate_poisson import BivariatePoissonModel
from pitchodds.model.dixon_coles import DixonColesModel
from pitchodds.model.negbin import NegBinModel

ARMS = [
    ("dixon_coles", DixonColesModel.fit),
    ("bivariate_poisson", BivariatePoissonModel.fit),
    ("negbin", NegBinModel.fit),
]
RPS_REGRESSION_TOL = 0.002


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    db = make_client(Settings.from_env())
    comp_ids = sorted(c["id"] for c in db.table("competitions").select("id").execute().data)

    # results[arm][cid] = BacktestResult
    results: dict[str, dict[int, BacktestResult]] = {name: {} for name, _ in ARMS}
    for cid in comp_ids:
        for name, fit in ARMS:
            res = backtest_competition(db, cid, fitter=fit)
            if res is not None:
                results[name][cid] = res
        done = {name for name, _ in ARMS if cid in results[name]}
        if done:
            print(f"  done competition {cid} ({', '.join(sorted(done))})")

    # Compare only on competitions every arm evaluated.
    common = set.intersection(*(set(results[name]) for name, _ in ARMS)) if comp_ids else set()
    n = len(common)
    print(f"\n{'='*78}\nGOAL-TOTALS EXPERIMENT — out-of-fold, {n} competitions\n{'='*78}")

    summary: dict[str, dict[str, float]] = {}
    for name, _ in ARMS:
        rs = [results[name][c] for c in common]
        tot = sum(r.n_test_matches for r in rs) or 1
        wrps = sum(r.model.rps * r.n_test_matches for r in rs) / tot
        ou = sum(r.model.brier_over25 < r.base_rate.brier_over25 for r in rs)
        btts = sum(r.model.brier_btts < r.base_rate.brier_btts for r in rs)
        summary[name] = {"wrps": wrps, "ou": ou, "btts": btts}

    print(f"\n{'arm':<20}{'1X2 RPS':>10}{'O/U beats base':>18}{'BTTS beats base':>18}")
    print("-" * 66)
    for name, _ in ARMS:
        s = summary[name]
        ou_str = f"{int(s['ou'])}/{n}"
        btts_str = f"{int(s['btts'])}/{n}"
        print(f"{name:<20}{s['wrps']:>10.4f}{ou_str:>18}{btts_str:>18}")

    def brier_delta(res: BacktestResult, market: str) -> float:
        if market == "ou":
            return res.model.brier_over25 - res.base_rate.brier_over25
        return res.model.brier_btts - res.base_rate.brier_btts

    for market, label in (("ou", "O/U 2.5"), ("btts", "BTTS")):
        print(f"\nPer-competition {label} Brier (model - base; negative beats base):")
        print(f"{'comp':>5}  " + "".join(f"{name[:10]:>12}" for name, _ in ARMS))
        for c in sorted(common):
            cells = "".join(f"{brier_delta(results[name][c], market):>12.4f}" for name, _ in ARMS)
            print(f"{c:>5}  {cells}")

    # Decision rule (spec §6), candidates vs the Dixon-Coles control.
    majority = n // 2 + 1
    dc_rps = summary["dixon_coles"]["wrps"]
    print(f"\n{'='*78}")
    print(
        f"DECISION (rule: beat base on O/U AND BTTS in >= {majority}/{n}; "
        f"1X2 RPS not worse by > {RPS_REGRESSION_TOL} vs dixon_coles)"
    )
    print("=" * 78)
    for name, _ in ARMS:
        if name == "dixon_coles":
            continue
        s = summary[name]
        ou_ok = s["ou"] >= majority
        btts_ok = s["btts"] >= majority
        rps_ok = s["wrps"] <= dc_rps + RPS_REGRESSION_TOL
        ships = ou_ok and btts_ok and rps_ok
        print(
            f"{name:<20} O/U {int(s['ou'])}/{n} {'OK' if ou_ok else 'no':<4} "
            f"BTTS {int(s['btts'])}/{n} {'OK' if btts_ok else 'no':<4} "
            f"RPS {s['wrps']:.4f} vs {dc_rps:.4f} {'OK' if rps_ok else 'REGRESS':<8} "
            f"-> {'SHIP' if ships else 'DO NOT SHIP'}"
        )
    print()


if __name__ == "__main__":
    main()
