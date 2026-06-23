"""Shared walk-forward runner: fetch a competition's finished matches and backtest it.

Extracted so the gate (run_backtest), the totals diagnostic, and the recalibration evaluator all
use one definition of how a competition is fetched and held out. Read-only against Supabase.
"""

from __future__ import annotations

import logging
from datetime import datetime

from supabase import Client

from ..model.dixon_coles import DixonColesModel, MatchResult
from ..model.scoreline import ScorelineFitter
from .backtest import BacktestResult, walk_forward

logger = logging.getLogger("pitchodds.backtest")

_PAGE = 1000
WARMUP_MATCHES = 200  # need at least this much history before scoring anything
REFIT_EVERY = 3  # refit every 3 date-groups — bounds runtime, never leaks future data
MIN_TEST_MATCHES = 30  # competitions with a thinner test window are reported as skipped


def parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def fetch_finished(db: Client, competition_id: int) -> list[dict]:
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


def to_results(rows: list[dict]) -> list[MatchResult]:
    return [
        MatchResult(
            home_team_id=r["home_team_id"],
            away_team_id=r["away_team_id"],
            home_goals=r["home_goals"],
            away_goals=r["away_goals"],
            utc_date=parse_dt(r["utc_date"]),
        )
        for r in rows
        if r["home_goals"] is not None and r["away_goals"] is not None
    ]


def backtest_competition(
    db: Client, competition_id: int, *, fitter: ScorelineFitter = DixonColesModel.fit
) -> BacktestResult | None:
    """Walk-forward the competition, holding out its most recent season. ``None`` if the
    competition has too little history or too thin a test window to evaluate. ``fitter`` selects
    the candidate scoreline model (default: Dixon-Coles)."""
    rows = fetch_finished(db, competition_id)
    results = to_results(rows)
    if len(results) < WARMUP_MATCHES + MIN_TEST_MATCHES:
        logger.warning(
            "Competition %d: too little history (%d) — skipped", competition_id, len(results)
        )
        return None

    latest_season = max(r["season_year"] for r in rows)
    test_dates = [parse_dt(r["utc_date"]) for r in rows if r["season_year"] == latest_season]
    result = walk_forward(
        results,
        warmup_matches=WARMUP_MATCHES,
        refit_every=REFIT_EVERY,
        min_test_date=min(test_dates),
        fitter=fitter,
    )
    if result.n_test_matches < MIN_TEST_MATCHES:
        logger.warning(
            "Competition %d: only %d test matches — skipped", competition_id, result.n_test_matches
        )
        return None
    return result
