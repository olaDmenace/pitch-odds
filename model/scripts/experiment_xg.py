"""xG experiment: per-competition w-sweep through the leak-free walk-forward, then §6 decision.

Run from model/:  uv run python scripts/experiment_xg.py

READ-ONLY against the DB except for writing model/data/xg_weights.json. For each competition and
each w in {0, .25, .5, .75, 1}, backtest with the xG-blend fitter, then apply the pre-registered
rule (eval/xg_decision.py). Prints a per-competition table and writes the chosen w per competition.
Requires match_xg to be populated (run scripts/run_ingest_xg.py first).
"""

from __future__ import annotations

import json
from pathlib import Path

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.runner import backtest_competition
from pitchodds.eval.xg_decision import ArmResult, choose_weight
from pitchodds.model.xg_blend import make_xg_blend_fitter

_WEIGHTS = (0.0, 0.25, 0.5, 0.75, 1.0)
_OUT = Path(__file__).resolve().parents[1] / "data" / "xg_weights.json"


def main() -> None:
    db = make_client(Settings.from_env())
    comp_ids = sorted(c["id"] for c in db.table("competitions").select("id").execute().data)

    chosen: dict[str, float] = {}
    print(f"\n{'comp':>5} " + " ".join(f"w={w:<4}" for w in _WEIGHTS) + "  -> chosen")
    for cid in comp_ids:
        arms: list[ArmResult] = []
        for w in _WEIGHTS:
            res = backtest_competition(db, cid, fitter=make_xg_blend_fitter(w), with_xg=True)
            if res is None:
                arms = []
                break
            arms.append(ArmResult(w, res.model.rps, res.model.brier_over25, res.model.brier_btts))
        if not arms:
            continue
        control = arms[0]
        w, _ = choose_weight(control, arms)
        chosen[str(cid)] = w
        cells = " ".join(f"{a.rps:.4f}" for a in arms)
        print(f"{cid:>5} {cells}  -> w={w} (control {control.rps:.4f})")

    _OUT.write_text(json.dumps(chosen, indent=2), encoding="utf-8")
    n_adopt = sum(1 for w in chosen.values() if w > 0)
    print(f"\nAdopted w>0 in {n_adopt}/{len(chosen)} competitions. Wrote {_OUT}.")


if __name__ == "__main__":
    main()
