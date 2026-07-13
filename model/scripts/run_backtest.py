"""Phase-2 evaluation gate: walk-forward backtest vs naive baselines (HANDOVER.md §7).

Run from model/:  uv run python scripts/run_backtest.py

For each competition we hold out its most recent season as the test window, walk through it
in date order refitting on all prior matches, and score the Dixon-Coles model against the
two naive baselines (base rates, always-home) on RPS (primary) plus Brier/log-loss on every
market. GATE: the model must beat both baselines on RPS across most competitions before
Phases 3-4 proceed. Reads Supabase only.
"""

from __future__ import annotations

import json
import logging
import time
from pathlib import Path

import httpx

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.lowdata import GAP_LIMIT, walk_forward_calibration
from pitchodds.eval.runner import (
    REFIT_EVERY,
    WARMUP_MATCHES,
    backtest_competition,
    fetch_finished,
    to_results,
)
from pitchodds.model.national_prior import (
    NEUTRAL_VENUE_COMPETITIONS,
    PRIOR_L2,
    load_ratings,
)
from pitchodds.model.shipconfig import COLD_START_L2, competition_xi, make_ship_fitter
from pitchodds.model.xg_blend import make_xg_blend_fitter

_RATINGS_CSV = Path(__file__).resolve().parents[1] / "data" / "national_ratings.csv"

logger = logging.getLogger("pitchodds.backtest")

# The published calibration MUST describe the model that actually makes the live predictions.
# run_predict fits adopted competitions with the xG blend (data/xg_weights.json), so the backtest
# has to evaluate the same blend for those competitions — otherwise the calibration page reports a
# goals-only model we no longer ship. Everything else stays plain Dixon-Coles (w=0).
_XG_WEIGHTS = Path(__file__).resolve().parents[1] / "data" / "xg_weights.json"


def _load_xg_weights() -> dict[int, float]:
    if not _XG_WEIGHTS.exists():
        return {}
    raw = json.loads(_XG_WEIGHTS.read_text(encoding="utf-8"))
    return {int(k): float(v) for k, v in raw.items() if float(v) > 0.0}


# The market's own RPS on the same holdout, measured by the pre-registered market experiment
# (scripts/experiment_market.py -> data/market_benchmark.json). Published alongside our RPS on
# /calibration — the honest yardstick. Empty file/absence just omits the columns.
_MARKET_BENCHMARK = Path(__file__).resolve().parents[1] / "data" / "market_benchmark.json"


def _load_market_benchmark() -> dict[int, dict]:
    if not _MARKET_BENCHMARK.exists():
        return {}
    raw = json.loads(_MARKET_BENCHMARK.read_text(encoding="utf-8"))
    return {int(k): v for k, v in raw.items()}


def _insert_calibration(db, row: dict) -> None:
    """Insert with bounded retries: a transient transport error at the end of a 15-minute
    walk-forward must not discard the whole run. A retry after a sent-but-unacked insert can at
    worst duplicate a row with identical values — readers take the latest per competition."""
    for attempt in range(4):
        try:
            db.table("calibration").insert(row).execute()
            return
        except httpx.TransportError as exc:
            if attempt == 3:
                raise
            logger.warning("calibration insert retry after %r", exc)
            time.sleep(float(2**attempt))


def _calibration_has_market_cols(db) -> bool:
    """True once migration 0012 added market_rps/market_n to calibration."""
    try:
        db.table("calibration").select("market_rps").limit(1).execute()
        return True
    except Exception:  # noqa: BLE001 — column probe; any failure means "not yet"
        return False


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    db = make_client(Settings.from_env())

    competition_ids = sorted(c["id"] for c in db.table("competitions").select("id").execute().data)
    xg_weights = _load_xg_weights()

    header = (
        f"\n{'comp':>5} {'n':>5} {'RPS':>7} {'base':>7} {'home':>7}  "
        f"{'1X2':>5} {'home':>5} {'O/U':>5} {'BTTS':>5} {'w':>4}"
    )
    print(header)
    print("-" * len(header))
    pass_base = pass_home = pass_over = pass_btts = evaluated = 0
    ratings = load_ratings(_RATINGS_CSV)
    market_benchmark = _load_market_benchmark()
    market_cols = _calibration_has_market_cols(db) if market_benchmark else False
    for cid in competition_ids:
        w = xg_weights.get(cid, 0.0)
        if w > 0.0:
            # Pin the blend's recency decay to the shipped per-competition xi (gate == ship).
            res = backtest_competition(
                db, cid, fitter=make_xg_blend_fitter(w, xi=competition_xi(cid)), with_xg=True
            )
        else:
            # Fit each walk-forward window with the SHIPPED configuration (shipconfig) — prior,
            # ridge, neutral-venue handling and all — so the published calibration provably
            # describes the model run_predict ships, whatever the eligibility thresholds are.
            res = backtest_competition(db, cid, fitter=make_ship_fitter(cid, ratings))
        if res is None:
            continue
        evaluated += 1
        pass_base += res.beats_base_rate
        pass_home += res.beats_always_home
        pass_over += res.beats_base_rate_over25
        pass_btts += res.beats_base_rate_btts
        row = {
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
            "notes": (
                f"walk-forward, refit_every={REFIT_EVERY}, warmup={WARMUP_MATCHES}, " f"blend_w={w}"
            ),
        }
        # The market's RPS on (a subset of) the same holdout — measured once by the market
        # experiment on odds-covered matches. n differs from n_test where odds coverage does;
        # market_n records that honestly.
        if market_cols and cid in market_benchmark:
            row["market_rps"] = market_benchmark[cid]["market_rps"]
            row["market_n"] = market_benchmark[cid]["n"]
        _insert_calibration(db, row)

        def mark(ok: bool) -> str:
            return "PASS" if ok else "FAIL"

        print(
            f"{cid:>5} {res.n_test_matches:>5} {res.model.rps:>7.4f} "
            f"{res.base_rate.rps:>7.4f} {res.always_home_rps:>7.4f}  "
            f"{mark(res.beats_base_rate):>5} {mark(res.beats_always_home):>5} "
            f"{mark(res.beats_base_rate_over25):>5} {mark(res.beats_base_rate_btts):>5} {w:>4}"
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

    _low_data_calibration_guard(db)


def _low_data_calibration_guard(db) -> None:
    """Cover the blind spot the walk-forward above can't reach: neutral-venue tournaments have far
    fewer than ~230 matches, so they're never scored by the main gate. Run a leak-free small-warmup
    walk-forward on them and fail loudly if predicted Over-2.5 is grossly out of line with reality —
    the exact miscalibration that once slipped through unevaluated."""
    ratings = load_ratings(_RATINGS_CSV)
    header = f"{'comp':>5} {'n':>4} {'pred_over':>9} {'act_over':>9} {'gap':>7} {'RPS':>6}  result"
    print("LOW-DATA CALIBRATION GUARD (tournaments the gate above is too short to score)")
    print(header)
    print("-" * len(header))
    failures = []
    for cid in sorted(NEUTRAL_VENUE_COMPETITIONS):
        results = to_results(fetch_finished(db, cid))
        chk = walk_forward_calibration(
            cid, results, ratings, neutral=True, prior_l2=PRIOR_L2, coldstart_l2=COLD_START_L2
        )
        if chk is None:
            print(f"{cid:>5}    — too few scored matches — skipped")
            continue
        if not chk.ok:
            failures.append(cid)
        print(
            f"{cid:>5} {chk.n:>4} {chk.mean_p_over:>9.3f} {chk.actual_over:>9.3f} "
            f"{chk.gap:>+7.3f} {chk.rps_1x2:>6.3f}  {'PASS' if chk.ok else 'FAIL'}"
        )
    print("-" * len(header))
    if failures:
        raise SystemExit(
            f"CALIBRATION GUARD FAILED for competitions {failures}: predicted Over-2.5 is off "
            f"actual by more than {GAP_LIMIT:.2f}. The tournament goal level is miscalibrated "
            "— see model/eval/lowdata.py and the goal-level baseline in DixonColesModel.fit."
        )
    print(f"CALIBRATION GUARD: PASS (all within {GAP_LIMIT:.2f} of actual Over-2.5)\n")


if __name__ == "__main__":
    main()
