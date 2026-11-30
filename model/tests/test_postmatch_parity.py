"""Scoring and slip settlement exist twice: here, and in the live-tick Edge Function
(supabase/functions/live-tick/postmatch.ts), which runs them on the Supabase clock.

tests/fixtures/postmatch_parity.json is the contract between the two. This test checks the
Python side reproduces it; postmatch.test.ts checks the TypeScript side against the same file.
After an intended change to either, regenerate with
    uv run python tests/test_postmatch_parity.py
and port the change to the other side until both tests pass.
"""

from __future__ import annotations

import itertools
import json
import random
from pathlib import Path
from typing import Any

import pytest

from pitchodds.eval.scoring import score_prediction
from pitchodds.slips import resettle_patch

FIXTURE = Path(__file__).parent / "fixtures" / "postmatch_parity.json"
_PICKS = {"1x2": ("home", "draw", "away"), "ou25": ("over", "under"), "btts": ("yes", "no")}
_SCORES = [(0, 0), (1, 0), (0, 1), (1, 1), (2, 0), (2, 1), (1, 2), (3, 0), (2, 2), (3, 2), (0, 4)]


def _cases() -> dict[str, Any]:
    rng = random.Random(20261130)
    scoring = []
    probs = [(0.5, 0.3, 0.2), (0.36, 0.33, 0.31), (0.3, 0.4, 0.3), (0.1, 0.2, 0.7), (0.4, 0.4, 0.2)]
    probs += [
        tuple(x / sum(t) for x in t) for t in ([rng.random() for _ in range(3)] for _ in range(25))
    ]
    for i, (ph, pd, pa) in enumerate(probs):
        hg, ag = _SCORES[i % len(_SCORES)]
        tops = None
        if i % 4:
            tops = [
                {"home": h, "away": a, "prob": round(rng.random() / 5, 4)}
                for h, a in rng.sample(_SCORES, 3)
            ]
        pred = {
            "p_home": ph,
            "p_draw": pd,
            "p_away": pa,
            "p_over_25": rng.random(),
            "p_btts_yes": rng.random(),
            "top_scores": tops,
        }
        scoring.append(
            {
                "pred": pred,
                "home_goals": hg,
                "away_goals": ag,
                "expected": score_prediction(pred, hg, ag),
            }
        )

    slips = []
    legs_all = [
        {"match_id": 100 + n, "market": m, "pick": p, "model_p": 0.6, "book_odds": 1.5}
        for n, (m, p) in enumerate((m, p) for m, ps in _PICKS.items() for p in ps)
    ]
    for n, (status, prior) in enumerate(
        itertools.product(("pending", "lost"), (None, "pending", "won"))
    ):
        for k in range(6):
            legs = [dict(leg) for leg in rng.sample(legs_all, rng.randint(1, 5))]
            for leg in legs:
                if prior is not None:
                    leg["result"] = prior
            if status == "lost":
                legs[0]["result"] = "lost"
            results = {leg["match_id"]: rng.choice(_SCORES) for leg in legs if rng.random() < 0.7}
            slip = {"id": n * 10 + k, "status": status, "legs": legs}
            slips.append(
                {
                    "slip": slip,
                    "results": {str(mid): list(sc) for mid, sc in results.items()},
                    "expected": resettle_patch(slip, results),
                }
            )
    return {"scoring": scoring, "slips": slips}


def _load() -> dict[str, Any]:
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def test_fixture_covers_every_market() -> None:
    seen = {(leg["market"], leg["pick"]) for c in _load()["slips"] for leg in c["slip"]["legs"]}
    assert seen == {(m, p) for m, ps in _PICKS.items() for p in ps}


def test_scoring_matches_fixture() -> None:
    for c in _load()["scoring"]:
        got = score_prediction(c["pred"], c["home_goals"], c["away_goals"])
        for k, want in c["expected"].items():
            assert got[k] == (
                pytest.approx(want, abs=1e-12) if isinstance(want, float) else want
            ), k


def test_settlement_matches_fixture() -> None:
    for c in _load()["slips"]:
        results = {int(mid): (sc[0], sc[1]) for mid, sc in c["results"].items()}
        assert resettle_patch(c["slip"], results) == c["expected"]


if __name__ == "__main__":
    FIXTURE.write_text(json.dumps(_cases(), indent=1) + "\n", encoding="utf-8")
    print(f"wrote {FIXTURE}")
