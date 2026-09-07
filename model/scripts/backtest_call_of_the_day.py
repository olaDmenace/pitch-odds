"""How often would the Call of the Day have fired, and how often would it have landed?

Evidence for the 2026-09-07 tier addition. Replays each past slate through
build_call_of_the_day() using the predictions and odds we actually held, then settles the
pick against the real result. Reports availability (how many days it exists at all) and the
realised land rate against the model's own claim — a tier that promises "right most days"
has to prove it before it goes on the front page.

Run from model/:  uv run python scripts/backtest_call_of_the_day.py [days]
"""

from __future__ import annotations

import statistics
import sys
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.slips import (
    build_banker,
    build_call_of_the_day,
    build_slip,
    leg_candidates,
    leg_result,
)


def main() -> None:
    days = int(sys.argv[1]) if len(sys.argv) > 1 else 45
    db = make_client(Settings.from_env())
    start = (datetime.now(UTC) - timedelta(days=days)).date()

    matches = (
        db.table("matches")
        .select("id, utc_date, status, home_goals, away_goals")
        .gte("utc_date", start.isoformat())
        .lte("utc_date", datetime.now(UTC).isoformat())
        .order("utc_date")
        .limit(3000)
        .execute()
        .data
    )
    finals = {
        m["id"]: (m["home_goals"], m["away_goals"])
        for m in matches
        if m["status"] == "FINISHED" and m["home_goals"] is not None
    }
    by_day: dict[str, list[dict]] = defaultdict(list)
    for m in matches:
        by_day[m["utc_date"][:10]].append(m)

    ids = [m["id"] for m in matches]
    latest_pred: dict[int, dict] = {}
    for i in range(0, len(ids), 60):
        for p in (
            db.table("predictions")
            .select("match_id, created_at, p_home, p_draw, p_away, p_over_25")
            .in_("match_id", ids[i : i + 60])
            .order("created_at", desc=True)
            .limit(2000)
            .execute()
            .data
        ):
            latest_pred.setdefault(p["match_id"], p)

    odds_raw: dict[int, dict[str, list[float]]] = {}
    for i in range(0, len(ids), 50):
        rows = (
            db.table("odds")
            .select("match_id, bookmaker, market, captured_at, home, draw, away, over, under")
            .in_("match_id", ids[i : i + 50])
            .order("captured_at", desc=True)
            .limit(2000)
            .execute()
            .data
        )
        latest: dict[tuple[int, str, str], dict] = {}
        for r in rows:
            latest.setdefault((r["match_id"], r["bookmaker"], r["market"]), r)
        for r in latest.values():
            slot = odds_raw.setdefault(r["match_id"], {})
            for key in ("home", "draw", "away", "over", "under"):
                if r.get(key):
                    slot.setdefault(key, []).append(float(r[key]))
    odds = {
        mid: {k: round(statistics.median(v), 2) for k, v in o.items()}
        for mid, o in odds_raw.items()
    }

    tiers = {
        "Call of the Day": lambda c: build_call_of_the_day(c),
        "The Banker": lambda c: build_banker(c),
        "3x": lambda c: build_slip(c, 3),
        "5x": lambda c: build_slip(c, 5),
    }
    stat = {k: {"days": 0, "settled": 0, "won": 0, "claimed": 0.0, "odds": []} for k in tiers}
    total_days = 0

    for day in sorted(by_day):
        cands = []
        for m in by_day[day]:
            pred, book = latest_pred.get(m["id"]), odds.get(m["id"])
            if pred and book:
                cands.extend(leg_candidates(m, pred, book))
        if not cands:
            continue
        total_days += 1
        for name, build in tiers.items():
            slip = build(cands)
            if slip is None:
                continue
            s = stat[name]
            s["days"] += 1
            s["odds"].append(slip["combined_odds"])
            # settle only when every leg's match has a final score
            if all(leg["match_id"] in finals for leg in slip["legs"]):
                s["settled"] += 1
                s["claimed"] += slip["model_prob"]
                if all(leg_result(leg, *finals[leg["match_id"]]) == "won" for leg in slip["legs"]):
                    s["won"] += 1

    print(f"\nReplay over {total_days} slate-days (last {days} days)\n")
    print(
        f"{'tier':<17}{'offered':>9}{'settled':>9}{'landed':>8}"
        f"{'actual':>9}{'model said':>12}{'avg odds':>10}"
    )
    for name in tiers:
        s = stat[name]
        if not s["settled"]:
            print(f"{name:<17}{s['days']:>9}{0:>9}{'-':>8}{'-':>9}{'-':>12}{'-':>10}")
            continue
        actual = s["won"] / s["settled"]
        claimed = s["claimed"] / s["settled"]
        print(
            f"{name:<17}{s['days']:>8}d{s['settled']:>9}{s['won']:>8}"
            f"{actual:>8.0%}{claimed:>12.0%}{statistics.mean(s['odds']):>10.2f}"
        )
    print(
        "\n'offered' = days the tier could be built at all; 'model said' = its own average claim."
    )


if __name__ == "__main__":
    main()
