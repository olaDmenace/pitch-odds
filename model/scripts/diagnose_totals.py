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
from datetime import datetime

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.backtest import BacktestResult, walk_forward
from pitchodds.model.dixon_coles import MatchResult

logger = logging.getLogger("pitchodds.diagnose")

_PAGE = 1000
WARMUP_MATCHES = 200
REFIT_EVERY = 3
MIN_TEST_MATCHES = 30
_NO_RESOLUTION = 0.0015  # resolution below this (Brier units) is treated as "no discrimination"


def _parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _fetch_finished(db: Client, competition_id: int) -> list[dict]:
    rows: list[dict] = []
    start = 0
    while True:
        page = (
            db.table("matches")
            .select("home_team_id, away_team_id, home_goals, away_goals, utc_date, season_year")
            .eq("competition_id", competition_id)
            .eq("status", "FINISHED")
            .order("utc_date")
            .range(start, start + _PAGE - 1)
            .execute()
            .data
        )
        rows.extend(page)
        if len(page) < _PAGE:
            return rows
        start += _PAGE


def _to_results(rows: list[dict]) -> list[MatchResult]:
    return [
        MatchResult(
            home_team_id=r["home_team_id"],
            away_team_id=r["away_team_id"],
            home_goals=r["home_goals"],
            away_goals=r["away_goals"],
            utc_date=_parse_dt(r["utc_date"]),
        )
        for r in rows
        if r["home_goals"] is not None and r["away_goals"] is not None
    ]


def _backtest(db: Client, competition_id: int) -> BacktestResult | None:
    rows = _fetch_finished(db, competition_id)
    results = _to_results(rows)
    if len(results) < WARMUP_MATCHES + MIN_TEST_MATCHES:
        return None
    latest_season = max(r["season_year"] for r in rows)
    test_dates = [_parse_dt(r["utc_date"]) for r in rows if r["season_year"] == latest_season]
    res = walk_forward(
        results,
        warmup_matches=WARMUP_MATCHES,
        refit_every=REFIT_EVERY,
        min_test_date=min(test_dates),
    )
    return res if res.n_test_matches >= MIN_TEST_MATCHES else None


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
        res = _backtest(db, cid)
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
