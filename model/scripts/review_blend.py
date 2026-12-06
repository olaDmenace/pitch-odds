"""Live review of the 0.8 market blend: are the strong calls honest, and is the Call rule right?

The two questions left open in docs/MODEL-CHANGELOG.md on 2026-12-05, to be answered once
about four weeks of matches have been played on the new weight:

1. Are the 80%+ calls still overconfident? (12 of 18 landed before the outage.)
2. Does the Call of the Day's selection rule (highest own probability) still pick out the
   places where we disagree with the price, which is where the pure model was wrong?

Read-only. Prints a Markdown report; `.github/workflows/blend-review.yml` posts it as an issue.
It reports numbers and applies no rule: any change to `slips.py` or the weight still needs its
own walk-forward and a changelog entry.

Run from model/:  uv run python scripts/review_blend.py [since YYYY-MM-DD]
"""

from __future__ import annotations

import sys
from collections.abc import Callable
from typing import Any

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.slips import BANKER_TARGET, CALL_TARGET

# First full day of predictions written with MARKET_BLEND_W = 0.8.
BLEND_08_FROM = "2026-12-06"
_PAGE = 1000
BANDS = ((0.0, 0.5), (0.5, 0.6), (0.6, 0.7), (0.7, 0.8), (0.8, 1.01))
GAP = 0.05  # a leg "disagrees with the price" when we are more than this above 1/odds
MIN_N = 30  # below this a land rate is an anecdote


def page_all(build: Callable[[], Any]) -> list[dict[str, Any]]:
    """PostgREST caps a read at 1000 rows; page until a short page comes back."""
    rows: list[dict[str, Any]] = []
    while True:
        chunk = build().range(len(rows), len(rows) + _PAGE - 1).execute().data
        rows += chunk
        if len(chunk) < _PAGE:
            return rows


def band_label(lo: float, hi: float) -> str:
    if lo == 0:
        return f"under {hi:.0%}"
    return f"{lo:.0%}+" if hi > 1 else f"{lo:.0%}-{hi:.0%}"


def calibration(title: str, calls: list[tuple[float, bool]]) -> list[str]:
    """One table: calls grouped by the probability we gave, with how often they landed."""
    out = [f"### {title}", "", "| We said | Calls | Average said | Landed |", "|---|---|---|---|"]
    for lo, hi in BANDS:
        grp = [(p, hit) for p, hit in calls if lo <= p < hi]
        if not grp:
            out.append(f"| {band_label(lo, hi)} | 0 | | |")
            continue
        said = sum(p for p, _ in grp) / len(grp)
        won = sum(hit for _, hit in grp)
        note = "" if len(grp) >= MIN_N else " (too few to judge)"
        out.append(
            f"| {band_label(lo, hi)} | {len(grp)} | {said:.1%} | "
            f"{won} of {len(grp)} = {won / len(grp):.1%}{note} |"
        )
    return out + [""]


def leg_line(label: str, legs: list[dict[str, Any]]) -> str:
    if not legs:
        return f"| {label} | 0 | | | |"
    n = len(legs)
    won = sum(leg["result"] == "won" for leg in legs)
    said = sum(leg["model_p"] for leg in legs) / n
    implied = sum(1 / leg["book_odds"] for leg in legs) / n
    note = "" if n >= MIN_N else " (too few to judge)"
    return f"| {label} | {n} | {said:.1%} | {implied:.1%} | {won} of {n} = {won / n:.1%}{note} |"


def main() -> None:
    since = sys.argv[1] if len(sys.argv) > 1 else BLEND_08_FROM
    client = make_client(Settings.from_env())

    comps = {
        c["id"]: c["code"] for c in client.table("competitions").select("id,code").execute().data
    }
    scores = page_all(
        lambda: client.table("prediction_scores")
        .select(
            "match_id,competition_id,utc_date,scored_at,p_home,p_draw,p_away,p_over_25,"
            "home_goals,away_goals,outcome_1x2,rps,hit_1x2"
        )
        .gte("utc_date", since)
        .order("id")
    )
    # One row per match: the latest scoring wins if a match was ever scored twice.
    by_match: dict[int, dict[str, Any]] = {}
    for s in sorted(scores, key=lambda r: r["scored_at"]):
        by_match[s["match_id"]] = s
    rows = [r for r in by_match.values() if r["hit_1x2"] is not None]

    print(f"## Live review of the 0.8 market blend, matches from {since}\n")
    if not rows:
        print("No scored matches in the window yet.")
        return
    last = max(r["utc_date"] for r in rows)[:10]
    rps = sum(r["rps"] for r in rows) / len(rows)
    hits = sum(bool(r["hit_1x2"]) for r in rows)
    print(
        f"{len(rows)} scored matches up to {last}. Result pick landed {hits} of {len(rows)} "
        f"= {hits / len(rows):.1%}. Mean RPS {rps:.4f} (lower is better).\n"
    )

    calls_1x2 = [(max(r["p_home"], r["p_draw"], r["p_away"]), bool(r["hit_1x2"])) for r in rows]
    calls_ou = []
    for r in rows:
        if r["p_over_25"] is None or r["home_goals"] is None:
            continue
        over = r["home_goals"] + r["away_goals"] > 2
        p = r["p_over_25"]
        calls_ou.append((p, over) if p >= 0.5 else (1 - p, not over))

    print("\n".join(calibration("Match result: the outcome we rated most likely", calls_1x2)))
    print("\n".join(calibration("Over/Under 2.5: the side we rated most likely", calls_ou)))

    strong = [r for r in rows if max(r["p_home"], r["p_draw"], r["p_away"]) >= 0.8]
    if strong:
        print("### The 80%+ result calls, by competition\n")
        print("| Competition | Calls | Landed |\n|---|---|---|")
        codes = sorted({comps.get(r["competition_id"], "?") for r in strong})
        for code in codes:
            grp = [r for r in strong if comps.get(r["competition_id"], "?") == code]
            print(f"| {code} | {len(grp)} | {sum(bool(r['hit_1x2']) for r in grp)} |")
        print()

    slips = page_all(
        lambda: client.table("daily_slips")
        .select("slip_date,target_odds,legs,combined_odds,model_prob,status")
        .gte("slip_date", since)
        .in_("status", ["won", "lost"])
        .order("id")
    )
    print("### Slips settled in the window\n")
    print("| Tier | Settled | We said | Landed |\n|---|---|---|---|")
    names = {CALL_TARGET: "Call of the Day", BANKER_TARGET: "The Banker"}
    for tier in sorted({s["target_odds"] for s in slips}):
        grp = [s for s in slips if s["target_odds"] == tier]
        won = sum(s["status"] == "won" for s in grp)
        said = sum(s["model_prob"] for s in grp) / len(grp)
        note = "" if len(grp) >= MIN_N else " (too few to judge)"
        print(
            f"| {names.get(tier, f'{tier}x')} | {len(grp)} | {said:.1%} | "
            f"{won} of {len(grp)} = {won / len(grp):.1%}{note} |"
        )
    print()

    # A leg can sit in several slips; count each once.
    uniq: dict[tuple[Any, Any, Any], dict[str, Any]] = {}
    for s in slips:
        for leg in s["legs"]:
            if leg.get("result") in ("won", "lost"):
                uniq[(leg["match_id"], leg["market"], leg["pick"])] = leg
    legs = list(uniq.values())
    call_legs = [
        leg
        for s in slips
        if s["target_odds"] == CALL_TARGET
        for leg in s["legs"]
        if leg.get("result") in ("won", "lost")
    ]

    def gap(leg: dict[str, Any]) -> float:
        return leg["model_p"] - 1 / leg["book_odds"]

    print("### Does disagreeing with the price still cost us?\n")
    print(
        f"Before the blend, legs more than {GAP:.0%} above the price-implied chance landed "
        "47.6% (n=82) against 76.6% (n=124) for legs at or below it.\n"
    )
    print("| Legs | Count | We said | Price implied | Landed |\n|---|---|---|---|---|")
    print(leg_line("All slip legs, at or below the price", [x for x in legs if gap(x) <= 0]))
    print(leg_line(f"All slip legs, up to {GAP:.0%} above", [x for x in legs if 0 < gap(x) <= GAP]))
    print(leg_line(f"All slip legs, more than {GAP:.0%} above", [x for x in legs if gap(x) > GAP]))
    print(leg_line(f"Call of the Day, within {GAP:.0%}", [x for x in call_legs if gap(x) <= GAP]))
    print(
        leg_line(
            f"Call of the Day, more than {GAP:.0%} above", [x for x in call_legs if gap(x) > GAP]
        )
    )
    print(
        "\nPrice-implied figures are raw (bookmaker margin included), so 'at or below the price' "
        "is a slightly generous bar.\n"
    )
    print(
        "**How to read this.** If the 80%+ row lands well under what we said on 30 or more "
        "calls, the strong calls are still overconfident. If Call of the Day legs far above the "
        "price land clearly less often than the rest, test a price guard on the Call in a "
        "walk-forward before changing `slips.py`. Record the outcome in "
        "`docs/MODEL-CHANGELOG.md` either way."
    )


if __name__ == "__main__":
    main()
