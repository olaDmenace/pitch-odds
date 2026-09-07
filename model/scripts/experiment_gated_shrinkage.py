"""Does DISAGREEMENT-GATED shrinkage beat both the pure model and a flat weight?

Offline replay only — reads history, writes nothing, changes no prediction.

The finding this tests (docs/MODEL-CHANGELOG.md): our model beats the market when it
disagrees moderately and loses badly when it disagrees wildly. A flat weight taxes both
alike. Gating shrinks only when we are far from the market:

    d = max |p_model - p_market|          (how far apart the two opinions are)
    w = 0                     if d <= lo   -> leave our call completely alone
    w = w_max                 if d >= hi   -> defer heavily to the market
    w = w_max * (d-lo)/(hi-lo) in between  -> ramp

Every (lo, hi, w_max) below is PRE-REGISTERED in this docstring before running, and nothing
is fitted to the data, so all matches are out-of-sample. Because several combinations are
tried at once, the best one's z-score is optimistic — a grid this size needs roughly |z| > 2.7
to mean what a single |z| > 1.96 would. Both are reported.

Three questions, not one:
  1. RPS — is the blend more accurate overall?
  2. Calibration — does it fix the overconfidence (claimed vs realised)?
  3. Slips — do high-confidence picks, the ones that feed the Call of the Day and The
     Banker, land closer to their claim?

Run from model/:  uv run python scripts/experiment_gated_shrinkage.py
"""

from __future__ import annotations

import statistics
from collections.abc import Callable

from pitchodds.config import Settings
from pitchodds.db import make_client

SIDES = ("home", "draw", "away")

# (lo, hi, w_max) — pre-registered, not tuned.
GATES: list[tuple[float, float, float]] = [
    (0.15, 0.35, 0.50),
    (0.15, 0.35, 0.75),
    (0.20, 0.40, 0.50),
    (0.20, 0.40, 0.75),
    (0.20, 0.40, 1.00),
    (0.25, 0.45, 0.75),
    (0.25, 0.45, 1.00),
    (0.30, 0.50, 1.00),
]


def rps(f: list[float], idx: int) -> float:
    cf = co = t = 0.0
    for i in range(2):
        cf += f[i]
        co += 1.0 if i == idx else 0.0
        t += (cf - co) ** 2
    return t / 2.0


def blend(model: list[float], market: list[float], w: float) -> list[float]:
    return [(1 - w) * m + w * k for m, k in zip(model, market, strict=True)]


def gate_weight(d: float, lo: float, hi: float, w_max: float) -> float:
    if d <= lo:
        return 0.0
    if d >= hi:
        return w_max
    return w_max * (d - lo) / (hi - lo)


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
        if not o or not all(o.get(k) for k in SIDES):
            continue
        raw = [1.0 / statistics.median(o[k]) for k in SIDES]
        tot = sum(raw)
        market = [r / tot for r in raw]
        model = [s["p_home"], s["p_draw"], s["p_away"]]
        out.append(
            {
                "model": model,
                "market": market,
                "idx": SIDES.index(s["outcome_1x2"]),
                "d": max(abs(a - b) for a, b in zip(model, market, strict=True)),
            }
        )
    return out


def paired(a: list[float], b: list[float]) -> tuple[float, float]:
    """(mean difference a-b, z). Negative mean = a is better (lower RPS)."""
    d = [x - y for x, y in zip(a, b, strict=True)]
    m = statistics.mean(d)
    se = (statistics.pstdev(d) or 1e-9) / (len(d) ** 0.5)
    return m, m / se


def calibration(rows: list[dict], f: Callable[[dict], list[float]]) -> tuple[float, float, int]:
    """Among picks the forecast rates >= 0.70 (the slip-leg zone): claimed vs realised."""
    claimed, hits = [], 0
    for r in rows:
        p = f(r)
        top = max(range(3), key=lambda i: p[i])
        if p[top] >= 0.70:
            claimed.append(p[top])
            hits += 1 if top == r["idx"] else 0
    if not claimed:
        return 0.0, 0.0, 0
    return statistics.mean(claimed), hits / len(claimed), len(claimed)


def main() -> None:
    rows = load()
    n = len(rows)
    pure = [rps(r["model"], r["idx"]) for r in rows]
    flat = [rps(blend(r["model"], r["market"], 0.20), r["idx"]) for r in rows]
    market = [rps(r["market"], r["idx"]) for r in rows]

    print(f"\n{n} matches with a settled result and pre-match 1X2 odds. Offline replay.\n")
    print("=== 1. ACCURACY (RPS, lower is better) ===\n")
    print(f"{'variant':<30}{'RPS':>9}{'vs pure':>10}{'z':>8}{'vs flat 0.2':>13}{'z':>8}")
    print(f"{'pure model':<30}{statistics.mean(pure):>9.4f}{'-':>10}{'-':>8}{'-':>13}{'-':>8}")
    mf, zf = paired(flat, pure)
    print(
        f"{'flat w=0.20':<30}{statistics.mean(flat):>9.4f}{mf:>+10.4f}{zf:>8.2f}{'-':>13}{'-':>8}"
    )

    best = None
    for lo, hi, wm in GATES:
        vals = [
            rps(blend(r["model"], r["market"], gate_weight(r["d"], lo, hi, wm)), r["idx"])
            for r in rows
        ]
        m1, z1 = paired(vals, pure)
        m2, z2 = paired(vals, flat)
        label = f"gated lo={lo} hi={hi} w={wm}"
        print(
            f"{label:<30}{statistics.mean(vals):>9.4f}{m1:>+10.4f}{z1:>8.2f}{m2:>+13.4f}{z2:>8.2f}"
        )
        if best is None or statistics.mean(vals) < best[0]:
            best = (statistics.mean(vals), lo, hi, wm, z1, z2)
    print(f"{'market only':<30}{statistics.mean(market):>9.4f}")

    assert best is not None
    _, lo, hi, wm, z1, z2 = best
    print(f"\nbest gate: lo={lo} hi={hi} w_max={wm}  (z vs pure {z1:+.2f}, z vs flat {z2:+.2f})")
    print("  grid of 8 — treat |z| > 2.7 as the bar, not 1.96")

    print("\n=== 2. CALIBRATION of high-confidence picks (the slip-leg zone) ===\n")
    print(f"{'variant':<30}{'picks >=70%':>12}{'claimed':>10}{'realised':>10}{'gap':>8}")
    for label, fn in (
        ("pure model", lambda r: r["model"]),
        ("flat w=0.20", lambda r: blend(r["model"], r["market"], 0.20)),
        (
            f"gated lo={lo} hi={hi} w={wm}",
            lambda r: blend(r["model"], r["market"], gate_weight(r["d"], lo, hi, wm)),
        ),
        ("market only", lambda r: r["market"]),
    ):
        c, real, k = calibration(rows, fn)
        if k == 0:
            print(f"{label:<30}{0:>12}")
            continue
        print(f"{label:<30}{k:>12}{c:>10.1%}{real:>10.1%}{real - c:>+8.1%}")
    print("\n  'gap' is realised minus claimed. Negative = the tier over-promises,")
    print("  which is what made every slip tier land below its own claim.")


if __name__ == "__main__":
    main()
