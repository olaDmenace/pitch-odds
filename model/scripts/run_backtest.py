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
from pathlib import Path

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.runner import REFIT_EVERY, WARMUP_MATCHES, backtest_competition
from pitchodds.model.xg_blend import make_xg_blend_fitter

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
    for cid in competition_ids:
        w = xg_weights.get(cid, 0.0)
        if w > 0.0:
            res = backtest_competition(db, cid, fitter=make_xg_blend_fitter(w), with_xg=True)
        else:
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
                "notes": (
                    f"walk-forward, refit_every={REFIT_EVERY}, warmup={WARMUP_MATCHES}, "
                    f"blend_w={w}"
                ),
            }
        ).execute()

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


if __name__ == "__main__":
    main()
