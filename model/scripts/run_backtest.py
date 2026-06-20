"""Phase-2 evaluation gate: walk-forward backtest vs naive baselines (HANDOVER.md §7).

Run from model/:  uv run python scripts/run_backtest.py

For each competition we hold out its most recent season as the test window, walk through it
in date order refitting on all prior matches, and score the Dixon-Coles model against the
two naive baselines (base rates, always-home) on RPS (primary) plus Brier/log-loss on every
market. GATE: the model must beat both baselines on RPS across most competitions before
Phases 3-4 proceed. Reads Supabase only.
"""

from __future__ import annotations

import logging
from datetime import datetime

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.backtest import BacktestResult, walk_forward
from pitchodds.model.dixon_coles import MatchResult

logger = logging.getLogger("pitchodds.backtest")

_PAGE = 1000
WARMUP_MATCHES = 200  # need at least this much history before scoring anything
REFIT_EVERY = 3  # refit every 3 date-groups — bounds runtime, never leaks future data
MIN_TEST_MATCHES = 30  # competitions with a thinner test window are reported as skipped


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


def backtest_competition(db: Client, competition_id: int) -> BacktestResult | None:
    rows = _fetch_finished(db, competition_id)
    results = _to_results(rows)
    if len(results) < WARMUP_MATCHES + MIN_TEST_MATCHES:
        logger.warning(
            "Competition %d: too little history (%d) — skipped", competition_id, len(results)
        )
        return None

    # Hold out the most recent season as the test window; train on everything before it.
    latest_season = max(r["season_year"] for r in rows)
    test_dates = [_parse_dt(r["utc_date"]) for r in rows if r["season_year"] == latest_season]
    min_test_date = min(test_dates)

    result = walk_forward(
        results,
        warmup_matches=WARMUP_MATCHES,
        refit_every=REFIT_EVERY,
        min_test_date=min_test_date,
    )
    if result.n_test_matches < MIN_TEST_MATCHES:
        logger.warning(
            "Competition %d: only %d test matches — skipped", competition_id, result.n_test_matches
        )
        return None
    return result


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    db = make_client(Settings.from_env())

    competition_ids = sorted(c["id"] for c in db.table("competitions").select("id").execute().data)

    header = (
        f"\n{'comp':>5} {'n':>5} {'RPS':>7} {'base':>7} {'home':>7}  "
        f"{'1X2':>5} {'home':>5} {'O/U':>5} {'BTTS':>5}"
    )
    print(header)
    print("-" * len(header))
    pass_base = pass_home = pass_over = pass_btts = evaluated = 0
    for cid in competition_ids:
        res = backtest_competition(db, cid)
        if res is None:
            continue
        evaluated += 1
        pass_base += res.beats_base_rate
        pass_home += res.beats_always_home
        pass_over += res.beats_base_rate_over25
        pass_btts += res.beats_base_rate_btts
        db.table("calibration").insert(
            {
                "competition_id": cid,
                "n_test": res.n_test_matches,
                "model_rps": res.model.rps,
                "base_rps": res.base_rate.rps,
                "home_rps": res.always_home_rps,
                "model_brier_1x2": res.model.brier_1x2,
                "model_brier_over25": res.model.brier_over25,
                "model_brier_btts": res.model.brier_btts,
                "base_brier_over25": res.base_rate.brier_over25,
                "base_brier_btts": res.base_rate.brier_btts,
                "model_logloss_1x2": res.model.logloss_1x2,
                "reliability": res.reliability_home,
                "notes": f"walk-forward, refit_every={REFIT_EVERY}, warmup={WARMUP_MATCHES}",
            }
        ).execute()

        def mark(ok: bool) -> str:
            return "PASS" if ok else "FAIL"

        print(
            f"{cid:>5} {res.n_test_matches:>5} {res.model.rps:>7.4f} "
            f"{res.base_rate.rps:>7.4f} {res.always_home_rps:>7.4f}  "
            f"{mark(res.beats_base_rate):>5} {mark(res.beats_always_home):>5} "
            f"{mark(res.beats_base_rate_over25):>5} {mark(res.beats_base_rate_btts):>5}"
        )

    print("-" * len(header))
    print(
        f"Evaluated {evaluated} competitions | 1X2 vs base {pass_base}/{evaluated} "
        f"| vs always-home {pass_home}/{evaluated} | O/U {pass_over}/{evaluated} "
        f"| BTTS {pass_btts}/{evaluated}"
    )
    majority = (evaluated + 1) // 2

    # Primary gate: 1X2 (RPS) must beat BOTH naive baselines across most competitions. This is
    # the load-bearing quality bar that Phases 3-4 depend on, and it's the market our edge lives
    # in (winner prediction is driven by relative team strength, which the model learns well).
    primary = evaluated > 0 and pass_base >= majority and pass_home >= majority
    print(
        f"\nPHASE 2 GATE (1X2 RPS): {'PASS' if primary else 'FAIL'} "
        f"(model beats both naive baselines on the match-result market across most competitions)"
    )

    # Secondary, informational: the goal-total markets are benchmarked against a *calibrated*
    # base rate — an unusually strong binary baseline. Parity here means "near base-rate on
    # totals", not a broken model, so we report it rather than gate on it. Tracked for the
    # goal-total forecasting improvement (see the tournament-bracket / model-quality roadmap).
    def market(passes: int) -> str:
        return f"{'edge' if passes >= majority else 'at base-rate'} ({passes}/{evaluated})"

    print(
        f"MARKET CHECKS (informational): Over/Under 2.5 {market(pass_over)} "
        f"| BTTS {market(pass_btts)}\n"
    )


if __name__ == "__main__":
    main()
