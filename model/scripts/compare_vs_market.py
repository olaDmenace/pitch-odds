"""Model vs the market: RPS on the SAME matches, over the same period.

The bookmaker consensus is the strongest widely-available benchmark in football forecasting —
harder to beat than any naive baseline and harder than most published models. This scores our
1X2 probabilities and the de-vigged market's on an identical match set, so the comparison is
like-for-like: same fixtures, same outcomes, same metric.

De-vig is plain normalisation of the implied probabilities (1/odds, rescaled to sum to 1).
It slightly flatters the market on favourites but is the standard, defensible choice.

Run from model/:  uv run python scripts/compare_vs_market.py [days]
"""

from __future__ import annotations

import statistics
import sys
from datetime import UTC, datetime, timedelta

from pitchodds.config import Settings
from pitchodds.db import make_client

SIDES = ("home", "draw", "away")


def rps(forecast: list[float], idx: int) -> float:
    """Ranked probability score for a 3-outcome ordered forecast (lower is better)."""
    cum_f = 0.0
    cum_o = 0.0
    total = 0.0
    for i in range(2):
        cum_f += forecast[i]
        cum_o += 1.0 if i == idx else 0.0
        total += (cum_f - cum_o) ** 2
    return total / 2.0


def main() -> None:
    days = int(sys.argv[1]) if len(sys.argv) > 1 else 30
    db = make_client(Settings.from_env())
    start = (datetime.now(UTC) - timedelta(days=days)).date().isoformat()

    scores = (
        db.table("prediction_scores")
        .select("match_id, p_home, p_draw, p_away, outcome_1x2, rps, utc_date")
        .gte("utc_date", start)
        .limit(2000)
        .execute()
        .data
    )
    if not scores:
        print("No scored matches in the window.")
        return
    ids = [s["match_id"] for s in scores]

    # Latest pre-match 1X2 snapshot per book, then the median across books.
    book: dict[int, dict[str, list[float]]] = {}
    for i in range(0, len(ids), 50):
        rows = (
            db.table("odds")
            .select("match_id, bookmaker, market, captured_at, home, draw, away")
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

    model_rps: list[float] = []
    market_rps: list[float] = []
    model_hits = 0
    market_hits = 0
    overround: list[float] = []

    for s in scores:
        o = book.get(s["match_id"])
        if not o or not all(k in o for k in SIDES):
            continue
        med = {k: statistics.median(v) for k, v in o.items()}
        raw = [1.0 / med[k] for k in SIDES]
        tot = sum(raw)
        overround.append(tot - 1.0)
        market = [r / tot for r in raw]
        model = [s["p_home"], s["p_draw"], s["p_away"]]
        idx = SIDES.index(s["outcome_1x2"])
        model_rps.append(rps(model, idx))
        market_rps.append(rps(market, idx))
        if model.index(max(model)) == idx:
            model_hits += 1
        if market.index(max(market)) == idx:
            market_hits += 1

    n = len(model_rps)
    if n == 0:
        print("No matches had both a score and pre-match 1X2 odds.")
        return
    mo = statistics.mean(model_rps)
    mk = statistics.mean(market_rps)
    diff = [a - b for a, b in zip(model_rps, market_rps, strict=True)]
    md = statistics.mean(diff)
    sd = statistics.pstdev(diff) or 1e-9
    se = sd / (n**0.5)

    print(f"\nModel vs market — {n} matches with both a settled result and pre-match odds")
    print(f"  (last {days} days; median across books; de-vig by normalisation)\n")
    print(f"  {'':<22}{'RPS':>9}{'argmax hit':>13}")
    print(f"  {'PitchOdds model':<22}{mo:>9.4f}{model_hits / n:>12.1%}")
    print(f"  {'Bookmaker market':<22}{mk:>9.4f}{market_hits / n:>12.1%}")
    print(f"\n  difference (model - market): {md:+.4f}  (negative = model better)")
    print(f"  standard error: {se:.4f}   z = {md / se:+.2f}")
    print(f"  average bookmaker overround: {statistics.mean(overround):.1%}")
    verdict = (
        "MODEL AHEAD"
        if md < -1.96 * se
        else "MARKET AHEAD" if md > 1.96 * se else "TOO CLOSE TO CALL"
    )
    print(f"  verdict at 95%: {verdict}")


if __name__ == "__main__":
    main()
