"""Shared walk-forward runner: fetch a competition's finished matches and backtest it.

Extracted so the gate (run_backtest), the totals diagnostic, and the recalibration evaluator all
use one definition of how a competition is fetched and held out. Read-only against Supabase.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from datetime import datetime

import httpx
from supabase import Client

from ..model.dixon_coles import DixonColesModel, MatchResult
from ..model.scoreline import ScorelineFitter
from .backtest import BacktestResult, walk_forward

logger = logging.getLogger("pitchodds.backtest")

_PAGE = 1000
_DB_RETRIES = 3
WARMUP_MATCHES = 200  # need at least this much history before scoring anything
REFIT_EVERY = 3  # refit every 3 date-groups — bounds runtime, never leaks future data
MIN_TEST_MATCHES = 30  # competitions with a thinner test window are reported as skipped


def parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def with_retries(fetch: Callable[[], list[dict]]) -> list[dict]:
    """Bounded retries around one Supabase read. Long local runs (backtests, experiments) issue
    many sequential reads; a single transient ReadTimeout must not abort a 20-minute job."""
    for attempt in range(_DB_RETRIES + 1):
        try:
            return fetch()
        except httpx.TransportError as exc:
            if attempt == _DB_RETRIES:
                raise
            logger.warning("Supabase read retry after %r", exc)
            time.sleep(float(2**attempt))
    raise AssertionError("unreachable")  # pragma: no cover


_with_retries = with_retries  # internal alias


def fetch_finished(db: Client, competition_id: int) -> list[dict]:
    rows: list[dict] = []
    start = 0
    while True:
        page = _with_retries(
            lambda lo=start, hi=start + _PAGE - 1: db.table("matches")
            .select("id, home_team_id, away_team_id, home_goals, away_goals, utc_date, season_year")
            .eq("competition_id", competition_id)
            .eq("status", "FINISHED")
            .order("utc_date")
            .range(lo, hi)
            .execute()
            .data
        )
        rows.extend(page)
        if len(page) < _PAGE:
            return rows
        start += _PAGE


def fetch_match_xg(db: Client, match_ids: list[int]) -> dict[int, tuple[float, float]]:
    """match_id -> (xg_home, xg_away) for the given matches (empty if the table is empty)."""
    out: dict[int, tuple[float, float]] = {}
    for i in range(0, len(match_ids), 200):
        chunk = match_ids[i : i + 200]
        rows = (
            db.table("match_xg")
            .select("match_id, xg_home, xg_away")
            .in_("match_id", chunk)
            .execute()
            .data
        )
        for r in rows:
            out[r["match_id"]] = (r["xg_home"], r["xg_away"])
    return out


def to_results(
    rows: list[dict], xg: dict[int, tuple[float, float]] | None = None
) -> list[MatchResult]:
    xg = xg or {}
    out: list[MatchResult] = []
    for r in rows:
        if r["home_goals"] is None or r["away_goals"] is None:
            continue
        xh, xa = xg.get(r["id"], (None, None))
        out.append(
            MatchResult(
                home_team_id=r["home_team_id"],
                away_team_id=r["away_team_id"],
                home_goals=r["home_goals"],
                away_goals=r["away_goals"],
                utc_date=parse_dt(r["utc_date"]),
                xg_home=xh,
                xg_away=xa,
            )
        )
    return out


def backtest_competition(
    db: Client,
    competition_id: int,
    *,
    fitter: ScorelineFitter = DixonColesModel.fit,
    with_xg: bool = False,
) -> BacktestResult | None:
    """Walk-forward the competition, holding out its most recent season. ``None`` if the
    competition has too little history or too thin a test window to evaluate. ``fitter`` selects
    the candidate scoreline model (default: Dixon-Coles). ``with_xg`` attaches each match's xG from
    ``match_xg`` onto the ``MatchResult`` (needed by the xG-blend fitter)."""
    rows = fetch_finished(db, competition_id)
    xg = fetch_match_xg(db, [r["id"] for r in rows]) if with_xg else None
    results = to_results(rows, xg)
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
