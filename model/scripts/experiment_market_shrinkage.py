"""Does shrinking our probabilities toward the market improve RPS? Pre-registered test.

Improvement-queue item 1 (docs/MODEL-CHANGELOG.md). The blend is

    p_final = (1 - w) * p_model + w * p_market_devigged

evaluated WALK-FORWARD: the weight applied to a match is chosen only from matches that
finished strictly before it, so nothing is fitted on the fixture it scores. The in-sample
curve is printed too, clearly labelled, because its SHAPE is informative even though its
minimum is optimistic.

This is using the market as a PRIOR, not betting against it — no leg or prediction is ever
selected because it disagrees with a price (ROADMAP.md 3.1, standing rejection). If adopted
it must be disclosed on the calibration page: our numbers would no longer be purely our own.

Run from model/:  uv run python scripts/experiment_market_shrinkage.py [warmup]
"""

from __future__ import annotations

import statistics
import sys

from pitchodds.config import Settings
from pitchodds.db import make_client

SIDES = ("home", "draw", "away")
GRID = [round(x / 20, 2) for x in range(21)]  # 0.00 .. 1.00 in 0.05 steps


def rps(f: list[float], idx: int) -> float:
    cum_f = cum_o = total = 0.0
    for i in range(2):
        cum_f += f[i]
        cum_o += 1.0 if i == idx else 0.0
        total += (cum_f - cum_o) ** 2
    return total / 2.0


def blend(model: list[float], market: list[float], w: float) -> list[float]:
    return [(1 - w) * m + w * k for m, k in zip(model, market, strict=True)]


def load() -> list[dict]:
    db = make_client(Settings.from_env())
    scores = (
        db.table("prediction_scores")
        .select("match_id, p_home, p_draw, p_away, outcome_1x2, utc_date")
        .order("utc_date")
        .limit(3000)
        .execute()
        .data
    )
    ids = [s["match_id"] for s in scores]
    book: dict[int, dict[str, list[float]]] = {}
    for i in range(0, len(ids), 50):
        rows = (
            db.table("odds")
            .select("match_id, bookmaker, captured_at, home, draw, away")
            .in_("match_id", ids[i : i + 50])
            .eq("market", "1x2")
            .order("captured_at", desc=True)
            .limit(2000)
            .execute()
            .data
        )
        latest: dict[tuple[int, str], dict] = {}
        for r in rows:
            latest.setdefault((r["match_id"], r["bookmaker"]), r)
        for r in latest.values():
            slot = book.setdefault(r["match_id"], {})
            for k in SIDES:
                if r.get(k):
                    slot.setdefault(k, []).append(float(r[k]))

    out = []
    for s in scores:
        o = book.get(s["match_id"])
        if not o or not all(k in o for k in SIDES):
            continue
        raw = [1.0 / statistics.median(o[k]) for k in SIDES]
        tot = sum(raw)
        out.append(
            {
                "date": s["utc_date"],
                "model": [s["p_home"], s["p_draw"], s["p_away"]],
                "market": [r / tot for r in raw],
                "idx": SIDES.index(s["outcome_1x2"]),
            }
        )
    return out


def mean_rps(rows: list[dict], w: float) -> float:
    return statistics.mean(rps(blend(r["model"], r["market"], w), r["idx"]) for r in rows)


def main() -> None:
    warmup = int(sys.argv[1]) if len(sys.argv) > 1 else 150
    rows = load()
    print(
        f"\n{len(rows)} scored matches with pre-match 1X2 odds "
        f"({rows[0]['date'][:10]} -> {rows[-1]['date'][:10]})"
    )

    print("\nIN-SAMPLE curve (shape only — its minimum is optimistic by construction):")
    for w in [0.0, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1.0]:
        print(f"   w={w:.2f}  RPS={mean_rps(rows, w):.4f}")
    best_in = min(GRID, key=lambda w: mean_rps(rows, w))
    print(f"   in-sample best w = {best_in:.2f}")

    if len(rows) <= warmup + 20:
        print(f"\nNot enough data for a walk-forward with warmup={warmup}.")
        return

    print(
        f"\nWALK-FORWARD (weight chosen only from matches before each fixture, "
        f"warmup={warmup}):"
    )
    wf_model, wf_blend, wf_market, chosen = [], [], [], []
    for i in range(warmup, len(rows)):
        past = rows[:i]
        w = min(GRID, key=lambda x: mean_rps(past, x))
        chosen.append(w)
        r = rows[i]
        wf_model.append(rps(r["model"], r["idx"]))
        wf_blend.append(rps(blend(r["model"], r["market"], w), r["idx"]))
        wf_market.append(rps(r["market"], r["idx"]))

    n = len(wf_model)
    mo, mb, mk = statistics.mean(wf_model), statistics.mean(wf_blend), statistics.mean(wf_market)
    diff = [b - m for b, m in zip(wf_blend, wf_model, strict=True)]
    md = statistics.mean(diff)
    se = (statistics.pstdev(diff) or 1e-9) / (n**0.5)
    print(f"   evaluated on {n} out-of-sample matches")
    print(f"   pure model : RPS {mo:.4f}")
    print(f"   blended    : RPS {mb:.4f}")
    print(f"   market only: RPS {mk:.4f}")
    print(
        f"   weight chosen: median {statistics.median(chosen):.2f}, "
        f"range {min(chosen):.2f}-{max(chosen):.2f}"
    )
    print(f"\n   blend - model = {md:+.4f}  (negative = blending WINS)")
    print(f"   se {se:.4f}   z {md / se:+.2f}")
    if md < -1.96 * se:
        print("   VERDICT: adopt — blending beats the pure model at 95%.")
    elif md > 1.96 * se:
        print("   VERDICT: reject — blending is worse at 95%.")
    else:
        print("   VERDICT: not proven on this sample — do not ship yet.")

    # A FIXED, pre-registered weight fits nothing, so every match is out-of-sample and the
    # whole record can be used. Modest weights are the interesting ones: the free optimiser
    # above wants w~0.9, which would make our published numbers essentially the market's
    # numbers — better RPS, but no longer a model anyone can inspect or explain. These rows
    # say how much of the gain a defensible amount of shrinkage actually buys.
    print(f"\nFIXED pre-registered weights (no fitting — all {len(rows)} matches out-of-sample):")
    base = [rps(r["model"], r["idx"]) for r in rows]
    for w in (0.10, 0.15, 0.20, 0.25, 0.30, 0.40):
        blended = [rps(blend(r["model"], r["market"], w), r["idx"]) for r in rows]
        d = [b - m for b, m in zip(blended, base, strict=True)]
        m_d = statistics.mean(d)
        s_e = (statistics.pstdev(d) or 1e-9) / (len(d) ** 0.5)
        flag = "significant" if abs(m_d) > 1.96 * s_e else "not significant"
        print(
            f"   w={w:.2f}  RPS {statistics.mean(blended):.4f}  "
            f"delta {m_d:+.4f}  z {m_d / s_e:+.2f}  ({flag})"
        )


if __name__ == "__main__":
    main()
