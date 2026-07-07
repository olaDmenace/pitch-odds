"""Pre-registered experiment: per-competition recency decay (xi).

Run from model/:  uv run python scripts/experiment_xi.py

DEFAULT_XI (0.0018, ~1-year half-life) ships everywhere today. This runs the SAME leak-free
walk-forward the Phase-2 gate uses, once per candidate xi, per competition, with everything else
held at the shipped configuration (xG blend weight, prior/ridge/neutral via shipconfig). A
non-default xi is adopted only when it beats the default's test RPS by at least ADOPT_MARGIN —
selection over a 4-point grid on a few-hundred-match holdout overfits easily, so ties and hairline
wins stay on the default.

Output: data/xi_weights.json ({competition_id: xi}, adopted comps only), which shipconfig loads —
so run_predict, run_backtest, and the guard all switch together. After adopting, re-run
run_backtest so the published calibration describes the newly shipped configuration.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.runner import backtest_competition
from pitchodds.model.dixon_coles import DEFAULT_XI
from pitchodds.model.national_prior import load_ratings
from pitchodds.model.shipconfig import fit_kwargs
from pitchodds.model.xg_blend import make_xg_blend_fitter

logger = logging.getLogger("pitchodds.experiment_xi")

_DATA = Path(__file__).resolve().parents[1] / "data"
_OUT = _DATA / "xi_weights.json"

# Half-lives ~2.1y / ~1.05y (shipped default) / ~0.68y / ~0.47y.
XI_GRID = (0.0009, DEFAULT_XI, 0.0028, 0.0040)
ADOPT_MARGIN = 0.0005  # min RPS improvement over the default to adopt


def _fitter_for(cid: int, xi: float, blend_w: float, ratings: dict[int, float]):
    """The shipped fitter with only xi swapped — every other knob comes from shipconfig."""
    if blend_w > 0.0:
        return make_xg_blend_fitter(blend_w, xi=xi), True

    def fitter(matches, *, ref_date, xi=xi, max_goals=10):  # noqa: ARG001 — grid xi wins
        from pitchodds.model.dixon_coles import DixonColesModel

        matches = list(matches)
        kwargs = fit_kwargs(cid, matches, ratings)
        kwargs["xi"] = xi  # the candidate under test, not the currently-shipped value
        return DixonColesModel.fit(matches, ref_date=ref_date, max_goals=max_goals, **kwargs)

    return fitter, False


def main() -> None:
    logging.basicConfig(level=logging.WARNING)  # silence per-fit chatter; we print a table
    db = make_client(Settings.from_env())
    ratings = load_ratings(_DATA / "national_ratings.csv")
    xg_weights = {}
    xg_file = _DATA / "xg_weights.json"
    if xg_file.exists():
        xg_weights = {
            int(k): float(v)
            for k, v in json.loads(xg_file.read_text(encoding="utf-8")).items()
            if float(v) > 0.0
        }

    competition_ids = sorted(c["id"] for c in db.table("competitions").select("id").execute().data)
    adopted: dict[int, float] = {}
    print(f"{'comp':>5} " + " ".join(f"xi={x:<7g}" for x in XI_GRID) + "  best     verdict")
    for cid in competition_ids:
        w = xg_weights.get(cid, 0.0)
        rps: dict[float, float] = {}
        for xi in XI_GRID:
            fitter, with_xg = _fitter_for(cid, xi, w, ratings)
            res = backtest_competition(db, cid, fitter=fitter, with_xg=with_xg)
            if res is None:
                break
            rps[xi] = res.model.rps
        if not rps:
            print(f"{cid:>5}  (skipped — too little history for the walk-forward)")
            continue
        best_xi = min(rps, key=lambda x: rps[x])
        default_rps = rps[DEFAULT_XI]
        row = " ".join(f"{rps[x]:.4f}  " for x in XI_GRID)
        if best_xi != DEFAULT_XI and rps[best_xi] < default_rps - ADOPT_MARGIN:
            adopted[cid] = best_xi
            verdict = f"ADOPT xi={best_xi:g} (RPS -{default_rps - rps[best_xi]:.4f})"
        else:
            verdict = "keep default"
        print(f"{cid:>5} {row} {best_xi:<8g} {verdict}")

    _OUT.write_text(json.dumps({str(k): v for k, v in adopted.items()}, indent=2), "utf-8")
    print(f"\nWrote {_OUT.name}: {adopted if adopted else '{} (default xi everywhere)'}")
    if adopted:
        print("Re-run run_backtest.py so the published calibration matches the new config.")


if __name__ == "__main__":
    main()
