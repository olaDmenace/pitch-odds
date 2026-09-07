"""Replay past slates through the OLD and NEW slip builders and compare tier accuracy.

Verification for the 2026-09-07 closing-leg change: the old builder took the first leg that
pushed combined odds past the target, which routinely overshot (a "3x" published at 6.56).
The new one closes with the leg landing nearest the target. Same candidate pool, same
most-probable-first ordering — so any difference here is purely tier tightness.

Run from model/:  uv run python scripts/replay_slip_tiers.py [days]
"""

from __future__ import annotations

import statistics
import sys
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from typing import Any

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.slips import MAX_LEGS, TARGETS, build_slip, leg_candidates, slip_key


def old_build_slip(candidates: list[dict[str, Any]], target: int) -> dict[str, Any] | None:
    """The pre-2026-09-07 builder, verbatim, for comparison."""
    chosen: list[dict[str, Any]] = []
    used: set[int] = set()
    combined = 1.0
    prob = 1.0
    for c in sorted(candidates, key=lambda c: -c["model_p"]):
        if c["match_id"] in used:
            continue
        chosen.append(c)
        used.add(c["match_id"])
        combined *= c["book_odds"]
        prob *= c["model_p"]
        if combined >= target:
            return {
                "target_odds": target,
                "legs": chosen,
                "combined_odds": round(combined, 2),
                "model_prob": round(prob, 4),
            }
        if len(chosen) >= MAX_LEGS:
            return None
    return None


def main() -> None:
    days = int(sys.argv[1]) if len(sys.argv) > 1 else 21
    db = make_client(Settings.from_env())
    start = (datetime.now(UTC) - timedelta(days=days)).date()

    matches = (
        db.table("matches")
        .select("id, utc_date, status")
        .gte("utc_date", start.isoformat())
        .order("utc_date")
        .limit(2000)
        .execute()
        .data
    )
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

    stats = {"old": [], "new": []}
    dupes = {"old": 0, "new": 0}
    print(f"{'date':<12}{'tier':>5}{'OLD odds':>10}{'NEW odds':>10}   verdict")
    for day in sorted(by_day):
        cands = []
        for m in by_day[day]:
            pred, book = latest_pred.get(m["id"]), odds.get(m["id"])
            if pred and book:
                cands.extend(leg_candidates(m, pred, book))
        if not cands:
            continue
        seen = {"old": set(), "new": set()}
        for target in TARGETS:
            o = old_build_slip(cands, target)
            n = build_slip(cands, target)
            if o:
                stats["old"].append(o["combined_odds"] / target)
                k = slip_key(o)
                if k in seen["old"]:
                    dupes["old"] += 1
                seen["old"].add(k)
            if n:
                stats["new"].append(n["combined_odds"] / target)
                k = slip_key(n)
                if k in seen["new"]:
                    dupes["new"] += 1
                seen["new"].add(k)
            if o and n and abs(o["combined_odds"] - n["combined_odds"]) > 0.01:
                print(
                    f"{day:<12}{target:>4}x{o['combined_odds']:>10.2f}{n['combined_odds']:>10.2f}"
                    f"   tightened {o['combined_odds'] / target:.2f}x"
                    f" -> {n['combined_odds'] / target:.2f}x target"
                )

    def report(label: str) -> None:
        r = stats[label]
        if not r:
            return
        bad = sum(1 for x in r if x >= 1.4)
        print(
            f"  {label.upper():<4} slips={len(r):<4} mean overshoot={statistics.mean(r):.2f}x  "
            f"max={max(r):.2f}x  >=1.4x target: {bad} ({bad / len(r):.0%})"
            f"  duplicate tiers={dupes[label]}"
        )

    print(f"\nReplay over {days} days:")
    report("old")
    report("new")


if __name__ == "__main__":
    main()
