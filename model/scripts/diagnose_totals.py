"""Totals diagnostic: is the Over/Under 2.5 + BTTS shortfall calibration or resolution?

Run from model/:  uv run python scripts/diagnose_totals.py

Re-runs the walk-forward backtest per competition (READ-ONLY — writes nothing) and prints the
Murphy decomposition of each totals market's Brier score:

    brier = reliability - resolution + uncertainty

- reliability = calibration error (a Platt/isotonic remap can only shrink this).
- resolution  = discrimination / information (recalibration cannot increase it).
- uncertainty = base-rate variance p(1-p) = the base-rate forecast's Brier.

The model beats the base rate iff resolution > reliability. If a market is resolution-limited
(resolution ~ 0) recalibration is a near-no-op and only a better model (bivariate Poisson /
overdispersion) adds skill. If reliability dominates, an out-of-fold per-competition Platt map
could claw back up to (uncertainty - resolution).
"""

from __future__ import annotations

import logging

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.runner import backtest_competition

logger = logging.getLogger("pitchodds.diagnose")

_NO_RESOLUTION = 0.0015  # resolution below this (Brier units) is treated as "no discrimination"


def _verdict(decomp: dict[str, float], model_brier: float, base_brier: float) -> str:
    rel, res, unc = decomp["reliability"], decomp["resolution"], decomp["uncertainty"]
    if model_brier < base_brier - 1e-6:
        return "beats base"
    if res < _NO_RESOLUTION:
        return "RESOLUTION-limited -> needs model"
    if rel > res and (unc - res) < base_brier - 1e-4:
        return "CALIBRATION-limited -> Platt may help"
    return "near-parity (no clear win)"


def _market_row(name: str, decomp: dict[str, float], model_brier: float, base_brier: float) -> str:
    return (
        f"  {name:<5} REL {decomp['reliability']:.4f}  RES {decomp['resolution']:.4f}  "
        f"UNC {decomp['uncertainty']:.4f}  | model {model_brier:.4f} vs base {base_brier:.4f}  "
        f"-> {_verdict(decomp, model_brier, base_brier)}"
    )


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    db = make_client(Settings.from_env())
    comps = {c["id"]: c["name"] for c in db.table("competitions").select("id, name").execute().data}

    # Weighted (by test matches) accumulators for the pooled summary.
    agg = {"over": [0.0, 0.0, 0.0], "btts": [0.0, 0.0, 0.0]}  # [REL, RES, UNC] * n
    total_n = 0
    verdict_counts: dict[str, int] = {}

    print(f"\n{'TOTALS DIAGNOSTIC — Murphy decomposition (read-only)':^88}")
    print("=" * 88)
    for cid in sorted(comps):
        res = backtest_competition(db, cid)
        if res is None:
            continue
        n = res.n_test_matches
        total_n += n
        print(f"\n{comps[cid]}  (n={n})")
        for key, name, decomp, mb, bb in (
            ("over", "O/U", res.over_decomp, res.model.brier_over25, res.base_rate.brier_over25),
            ("btts", "BTTS", res.btts_decomp, res.model.brier_btts, res.base_rate.brier_btts),
        ):
            print(_market_row(name, decomp, mb, bb))
            agg[key][0] += decomp["reliability"] * n
            agg[key][1] += decomp["resolution"] * n
            agg[key][2] += decomp["uncertainty"] * n
            v = _verdict(decomp, mb, bb)
            verdict_counts[f"{name}:{v}"] = verdict_counts.get(f"{name}:{v}", 0) + 1

    print("\n" + "=" * 88)
    print(f"WEIGHTED MEANS across {total_n} test matches:")
    for key, name in (("over", "O/U"), ("btts", "BTTS")):
        rel, res_, unc = (x / max(total_n, 1) for x in agg[key])
        floor = unc - res_  # best a perfect recalibration could reach
        tag = (
            "RESOLUTION-limited (recalibration ~no-op)"
            if res_ < _NO_RESOLUTION
            else "some discrimination present"
        )
        print(
            f"  {name:<5} REL {rel:.4f}  RES {res_:.4f}  UNC {unc:.4f}  "
            f"| Platt floor (UNC-RES) {floor:.4f}  -> {tag}"
        )
    print("\nVerdicts:")
    for k in sorted(verdict_counts):
        print(f"  {verdict_counts[k]:>2}x  {k}")
    print()


if __name__ == "__main__":
    main()
