"""Pre-registered experiment: market-implied expected goals blended into the model.

Run from model/:  uv run python scripts/experiment_market.py

For each competition with free historical odds (football-data.co.uk), walk the latest season
leak-free exactly like the Phase-2 gate (shipped fit config via shipconfig, warmup, refit
batching), and for every test match that has pre-match odds:

  - score the SHIPPED model's 1X2 (RPS),
  - score the MARKET's de-vigged 1X2 directly (the public benchmark),
  - invert the market's 1X2 + O/U-2.5 into implied expected goals, blend with the model's in
    lambda space at each w in W_GRID, rebuild the matrix, and score the blend.

Adoption rule (pre-registered): a competition adopts the best w only when its RPS beats the
pure model's by at least ADOPT_MARGIN. Output: data/market_weights.json + a printed table.

Pinnacle ('PS') odds are preferred per match, falling back to Bet365 — sharper book, same file.
The odds are collected 1-2 days pre-kickoff, matching our live prediction cadence (no
closing-odds flattery). NOTE: adopted weights must NOT ship until live odds capture exists;
run_predict blends only when a fresh pre-kickoff snapshot is present for the fixture.
"""

from __future__ import annotations

import json
import logging
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.lowdata import rps_1x2
from pitchodds.eval.runner import fetch_finished, to_results, with_retries
from pitchodds.ingest.oddshistory import (
    CSV_DIVISIONS,
    MIN_MATCH_RATE,
    OddsRow,
    crosswalk_season,
    fetch_season_csv,
    season_code,
)
from pitchodds.model.dixon_coles import derive_markets, score_matrix
from pitchodds.model.market import blend_lambdas, implied_lambdas, market_view
from pitchodds.model.national_prior import load_ratings
from pitchodds.model.shipconfig import make_ship_fitter

logger = logging.getLogger("pitchodds.experiment_market")

_DATA = Path(__file__).resolve().parents[1] / "data"
_OUT = _DATA / "market_weights.json"
_CACHE = _DATA / "odds_cache"

W_GRID = (0.25, 0.5, 0.75, 1.0)
ADOPT_MARGIN = 0.001
WARMUP = 200
REFIT_EVERY = 3
MIN_SCORED = 50  # need this many odds-covered test matches to judge a competition


def _team_roster(db, comp_matches: list[dict]) -> dict[int, list[str]]:
    ids = sorted(
        {m["home_team_id"] for m in comp_matches} | {m["away_team_id"] for m in comp_matches}
    )
    roster: dict[int, list[str]] = {}
    for i in range(0, len(ids), 200):
        chunk = ids[i : i + 200]
        rows = with_retries(
            lambda c=chunk: db.table("teams")
            .select("id, name, short_name, tla")
            .in_("id", c)
            .execute()
            .data
        )
        for t in rows:
            roster[t["id"]] = [t["name"], t["short_name"], t["tla"]]
    return roster


def _load_odds(db, cid: int, division: str, rows: list[dict]) -> dict[int, OddsRow]:
    """match_id -> preferred odds row (Pinnacle, else Bet365) across the comp's seasons."""
    seasons = sorted({m["season_year"] for m in rows})
    roster = _team_roster(db, rows)
    by_season: dict[int, list[dict]] = defaultdict(list)
    for m in rows:
        by_season[m["season_year"]].append(m)

    picked: dict[int, OddsRow] = {}
    for year in seasons:
        text = fetch_season_csv(division, season_code(year), cache_dir=_CACHE)
        if text is None:
            logger.warning("comp %d season %d: no CSV published — skipped", cid, year)
            continue
        odds, resolved, total = crosswalk_season(text, by_season[year], roster)
        rate = resolved / total if total else 0.0
        if rate < MIN_MATCH_RATE:
            raise SystemExit(
                f"comp {cid} season {year}: crosswalk resolved only {resolved}/{total} rows "
                f"({rate:.0%} < {MIN_MATCH_RATE:.0%}) — fix the name aliases before trusting this."
            )
        for r in odds:
            cur = picked.get(r.match_id)
            if cur is None or (cur.bookmaker == "B365" and r.bookmaker == "PS"):
                if r.h and r.d and r.a:
                    picked[r.match_id] = r
        print(f"  comp {cid} season {year}: {resolved}/{total} rows joined ({rate:.0%})")
    return picked


def evaluate(cid: int, db, ratings) -> dict | None:
    division = CSV_DIVISIONS[cid]
    rows = fetch_finished(db, cid)
    if len(rows) < WARMUP + MIN_SCORED:
        return None
    odds = _load_odds(db, cid, division, rows)
    # Mirror to_results' filtering so positions align with ids (it drops null-goal rows).
    kept = [r for r in rows if r["home_goals"] is not None and r["away_goals"] is not None]
    results = to_results(kept)
    assert len(results) == len(kept)

    latest_season = max(r["season_year"] for r in rows)
    test_from = min(
        datetime.fromisoformat(r["utc_date"].replace("Z", "+00:00"))
        for r in rows
        if r["season_year"] == latest_season
    )

    fitter = make_ship_fitter(cid, ratings)
    order = sorted(range(len(results)), key=lambda i: results[i].utc_date)
    model = None
    groups_since_fit = 0
    last_date = None
    n = 0
    rps = {"model": 0.0, "market": 0.0, **{f"w{w}": 0.0 for w in W_GRID}}

    for step, pos in enumerate(order):
        m = results[pos]
        # Strictly-earlier matches only (same-timestamp matches excluded on both sides).
        past = [results[i] for i in order[:step] if results[i].utc_date < m.utc_date]
        if m.utc_date < test_from or len(past) < WARMUP:
            continue
        row = odds.get(kept[pos]["id"])
        if row is None:
            continue
        if m.utc_date.date() != last_date:
            groups_since_fit += 1
            last_date = m.utc_date.date()
        if model is None or groups_since_fit >= REFIT_EVERY:
            model = fitter(past, ref_date=m.utc_date)
            groups_since_fit = 0
        if not (model.knows_team(m.home_team_id) and model.knows_team(m.away_team_id)):
            continue

        outcome = (
            "H" if m.home_goals > m.away_goals else "A" if m.home_goals < m.away_goals else "D"
        )
        pred = model.predict(m.home_team_id, m.away_team_id)
        mk = pred.markets
        view = market_view(row.h, row.d, row.a, row.over, row.under)
        lk_h, lk_a = implied_lambdas(view)

        n += 1
        rps["model"] += rps_1x2(mk["p_home"], mk["p_draw"], mk["p_away"], outcome)
        rps["market"] += rps_1x2(view.p_home, view.p_draw, view.p_away, outcome)
        for w in W_GRID:
            bh, ba = blend_lambdas(pred.lambda_home, pred.lambda_away, lk_h, lk_a, w)
            bm = derive_markets(score_matrix(bh, ba, model.rho, model.max_goals))
            rps[f"w{w}"] += rps_1x2(bm["p_home"], bm["p_draw"], bm["p_away"], outcome)

    if n < MIN_SCORED:
        return None
    return {"n": n, **{k: v / n for k, v in rps.items()}}


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    db = make_client(Settings.from_env())
    ratings = load_ratings(_DATA / "national_ratings.csv")

    adopted: dict[int, float] = {}
    benchmark: dict[int, dict] = {}
    header = (
        f"{'comp':>5} {'n':>4} {'model':>7} {'market':>7} "
        + " ".join(f"w={w:<5}" for w in W_GRID)
        + "  verdict"
    )
    print(header)
    print("-" * len(header))
    for cid in sorted(CSV_DIVISIONS):
        res = evaluate(cid, db, ratings)
        if res is None:
            print(f"{cid:>5}  (skipped — too little odds-covered history)")
            continue
        benchmark[cid] = {"market_rps": res["market"], "n": res["n"]}
        blends = {w: res[f"w{w}"] for w in W_GRID}
        best_w = min(blends, key=lambda w: blends[w])
        row = " ".join(f"{blends[w]:.4f}" for w in W_GRID)
        if blends[best_w] < res["model"] - ADOPT_MARGIN:
            adopted[cid] = best_w
            verdict = f"ADOPT w={best_w} (RPS -{res['model'] - blends[best_w]:.4f})"
        else:
            verdict = "keep pure model"
        print(f"{cid:>5} {res['n']:>4} {res['model']:>7.4f} {res['market']:>7.4f} {row}  {verdict}")

    _OUT.write_text(json.dumps({str(k): v for k, v in adopted.items()}, indent=2), "utf-8")
    (_DATA / "market_benchmark.json").write_text(
        json.dumps({str(k): v for k, v in benchmark.items()}, indent=2), "utf-8"
    )
    print(f"\nWrote {_OUT.name}: {adopted or '{} (no adoptions)'}")
    print("Wrote market_benchmark.json (market RPS per comp, for the public calibration page).")


if __name__ == "__main__":
    main()
