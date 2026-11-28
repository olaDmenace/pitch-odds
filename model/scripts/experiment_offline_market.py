"""Model vs bookmaker, fully offline: accuracy AND money.

Runs from the football-data.co.uk CSVs already cached in data/odds_cache (results plus
pre-match and closing odds, 8 leagues), so it needs no database and no network. For the most
recent season of each league it walks forward week by week - the model is fit only on matches
that finished before the week it predicts - and asks three questions:

1. ACCURACY: is the model, the market, or a blend of the two the better forecaster (RPS)?
2. HIT RATE: if we publish the strongest pick each day, how often does it land?
3. MONEY: staking 1 unit per pick, what is the return at the average price and at the best
   price across bookmakers - for "confident picks" and for "value" picks?

Caveat stated up front: the cache holds 2-3 seasons per league, so the model here trains on
less history than production does, and without xG. It is a floor for the model, not a ceiling.

Run from model/:  uv run python scripts/experiment_offline_market.py [--json out.json]
"""

from __future__ import annotations

import csv
import json
import math
import statistics
import sys
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from pathlib import Path

from pitchodds.model.dixon_coles import DEFAULT_XI, DixonColesModel, MatchResult

CACHE = Path(__file__).resolve().parents[1] / "data" / "odds_cache"
NEWCOMER_L2 = 5.0
MIN_TRAIN = 150  # matches of history before a league's predictions count
REFIT_DAYS = 7


def _f(row: dict, key: str) -> float | None:
    try:
        v = float(row.get(key) or "")
        return v if v > 1.0 else None
    except ValueError:
        return None


def load_division(div: str) -> list[dict]:
    rows: list[dict] = []
    for path in sorted(CACHE.glob(f"{div}_*.csv")):
        with path.open(encoding="utf-8-sig", errors="replace") as fh:
            for r in csv.DictReader(fh):
                try:
                    d = datetime.strptime(r["Date"], "%d/%m/%Y").replace(tzinfo=UTC)
                    hg, ag = int(r["FTHG"]), int(r["FTAG"])
                except (KeyError, ValueError):
                    continue
                rows.append(
                    {
                        "div": div,
                        "season": path.stem.split("_")[1],
                        "date": d,
                        "home": r["HomeTeam"],
                        "away": r["AwayTeam"],
                        "hg": hg,
                        "ag": ag,
                        "avg": [_f(r, "AvgH"), _f(r, "AvgD"), _f(r, "AvgA")],
                        "max": [_f(r, "MaxH"), _f(r, "MaxD"), _f(r, "MaxA")],
                        "close": [_f(r, "AvgCH"), _f(r, "AvgCD"), _f(r, "AvgCA")],
                        "ou_avg": [_f(r, "Avg>2.5"), _f(r, "Avg<2.5")],
                        "ou_max": [_f(r, "Max>2.5"), _f(r, "Max<2.5")],
                    }
                )
    rows.sort(key=lambda x: x["date"])
    return rows


def devig(odds: list[float | None]) -> list[float] | None:
    if any(o is None for o in odds):
        return None
    inv = [1.0 / o for o in odds]  # type: ignore[operator]
    s = sum(inv)
    return [i / s for i in inv]


def rps(f: list[float], idx: int) -> float:
    cum_f = cum_o = total = 0.0
    for i in range(len(f) - 1):
        cum_f += f[i]
        cum_o += 1.0 if i == idx else 0.0
        total += (cum_f - cum_o) ** 2
    return total / (len(f) - 1)


def walk_forward(div: str) -> list[dict]:
    rows = load_division(div)
    if not rows:
        return []
    ids: dict[str, int] = {}
    for r in rows:
        for side in ("home", "away"):
            ids.setdefault(r[side], len(ids) + 1)
    test_season = rows[-1]["season"]
    out: list[dict] = []
    model = None
    fitted_at: datetime | None = None
    for r in rows:
        if r["season"] != test_season:
            continue
        if (
            model is None
            or fitted_at is None
            or r["date"] - fitted_at >= timedelta(days=REFIT_DAYS)
        ):
            train = [
                MatchResult(ids[t["home"]], ids[t["away"]], t["hg"], t["ag"], t["date"])
                for t in rows
                if t["date"] < r["date"]  # strictly before: the time-series rule
            ]
            if len(train) < MIN_TRAIN:
                continue
            model = DixonColesModel.fit(
                train, ref_date=r["date"], xi=DEFAULT_XI, newcomer_l2=NEWCOMER_L2
            )
            fitted_at = r["date"]
        h, a = ids[r["home"]], ids[r["away"]]
        if not (model.knows_team(h) and model.knows_team(a)):
            continue
        m = model.predict(h, a).markets
        out.append(
            {
                **{k: r[k] for k in ("div", "home", "away", "hg", "ag", "avg", "max", "close")},
                "ou_avg": r["ou_avg"],
                "ou_max": r["ou_max"],
                "date": r["date"].date().isoformat(),
                "p": [m["p_home"], m["p_draw"], m["p_away"]],
                "p_over": m["p_over_25"],
            }
        )
    return out


def z_of(diffs: list[float]) -> float:
    if len(diffs) < 2:
        return 0.0
    sd = statistics.stdev(diffs)
    return statistics.mean(diffs) / (sd / math.sqrt(len(diffs))) if sd else 0.0


def roi(bets: list[tuple[bool, float]]) -> tuple[int, float, float]:
    """(n, hit rate, return per unit staked) for (won, decimal odds) bets at 1 unit each."""
    if not bets:
        return 0, 0.0, 0.0
    profit = sum((o - 1.0) if won else -1.0 for won, o in bets)
    return len(bets), sum(1 for w, _ in bets if w) / len(bets), profit / len(bets)


def main() -> None:
    preds: list[dict] = []
    for div in sorted({p.stem.split("_")[0] for p in CACHE.glob("*.csv")}):
        got = walk_forward(div)
        print(f"{div}: {len(got)} out-of-sample matches", flush=True)
        preds += got
    if "--json" in sys.argv:
        Path(sys.argv[sys.argv.index("--json") + 1]).write_text(json.dumps(preds))

    usable = []
    for p in preds:
        mk = devig(p["avg"])
        if mk is None or any(o is None for o in p["max"]):
            continue
        p["mk"] = mk
        p["idx"] = 0 if p["hg"] > p["ag"] else 1 if p["hg"] == p["ag"] else 2
        usable.append(p)
    n = len(usable)
    print(f"\n{n} matches with model + pre-match odds\n")

    print("== 1. ACCURACY (RPS, lower is better) ==")
    base = [rps(p["p"], p["idx"]) for p in usable]
    for w in (0.0, 0.2, 0.4, 0.5, 0.6, 0.8, 1.0):
        sc = [
            rps([(1 - w) * a + w * b for a, b in zip(p["p"], p["mk"], strict=True)], p["idx"])
            for p in usable
        ]
        tag = "pure model" if w == 0 else "pure market" if w == 1 else f"blend w={w}"
        print(
            f"  {tag:12s} {statistics.mean(sc):.4f}"
            f"   vs model {statistics.mean(sc) - statistics.mean(base):+.4f}"
            f"  z={z_of([s - b for s, b in zip(sc, base, strict=True)]):+.2f}"
        )

    def blend(p: dict, w: float) -> list[float]:
        return [(1 - w) * a + w * b for a, b in zip(p["p"], p["mk"], strict=True)]

    sources = {
        "model": lambda p: p["p"],
        "market": lambda p: p["mk"],
        "blend 0.5": lambda p: blend(p, 0.5),
    }

    print("\n== 2. CONFIDENT PICKS: back the most likely outcome when its probability >= t ==")
    print("  source      t     n   hit    claimed  ROI@avg  ROI@best")
    for name, fn in sources.items():
        for t in (0.55, 0.65, 0.70, 0.75):
            avg_b, max_b, claimed = [], [], []
            for p in usable:
                f = fn(p)
                k = max(range(3), key=lambda i: f[i])
                if f[k] < t:
                    continue
                won = k == p["idx"]
                avg_b.append((won, p["avg"][k]))
                max_b.append((won, p["max"][k]))
                claimed.append(f[k])
            cnt, hit, r_avg = roi(avg_b)
            _, _, r_max = roi(max_b)
            cl = statistics.mean(claimed) if claimed else 0
            print(
                f"  {name:10s} {t:.2f} {cnt:5d}  {hit:5.1%}  {cl:5.1%}"
                f"   {r_avg:+6.1%}   {r_max:+6.1%}"
            )

    print("\n== 3. PICK OF THE DAY: the single strongest pick each day ==")
    print("  source       days  landed  avg odds  ROI@avg  ROI@best")
    by_day: dict[str, list[dict]] = defaultdict(list)
    for p in usable:
        by_day[p["date"]].append(p)
    for name, fn in sources.items():
        for floor in (0.0, 0.70):
            avg_b, max_b = [], []
            for day in sorted(by_day):
                best = max(by_day[day], key=lambda p: max(fn(p)))
                f = fn(best)
                k = max(range(3), key=lambda i: f[i])
                if f[k] < floor:
                    continue
                won = k == best["idx"]
                avg_b.append((won, best["avg"][k]))
                max_b.append((won, best["max"][k]))
            cnt, hit, r_avg = roi(avg_b)
            _, _, r_max = roi(max_b)
            odds = statistics.mean(o for _, o in avg_b) if avg_b else 0
            label = f"{name}{' >=70%' if floor else ''}"
            print(
                f"  {label:16s} {cnt:4d}  {hit:5.1%}   {odds:5.2f}   {r_avg:+6.1%}   {r_max:+6.1%}"
            )

    print("\n== 4. VALUE PICKS: back any outcome where probability x price > 1 + edge ==")
    print("  source      edge     n   hit   ROI@avg  ROI@best  (priced at the avg line)")
    for name, fn in (("model", sources["model"]), ("blend 0.5", sources["blend 0.5"])):
        for edge in (0.02, 0.05, 0.10, 0.20):
            avg_b, max_b = [], []
            for p in usable:
                f = fn(p)
                for k in range(3):
                    if f[k] * p["avg"][k] > 1 + edge:
                        won = k == p["idx"]
                        avg_b.append((won, p["avg"][k]))
                        max_b.append((won, p["max"][k]))
            cnt, hit, r_avg = roi(avg_b)
            _, _, r_max = roi(max_b)
            print(f"  {name:10s} {edge:.2f} {cnt:6d} {hit:5.1%}   {r_avg:+6.1%}   {r_max:+6.1%}")

    print("\n== 5. THE PRICE OF THE BOOKMAKER'S MARGIN ==")
    over_avg = statistics.mean(sum(1 / o for o in p["avg"]) - 1 for p in usable)
    over_max = statistics.mean(sum(1 / o for o in p["max"]) - 1 for p in usable)
    print(f"  average overround at the average price: {over_avg:.2%}")
    print(f"  average overround at the best price:    {over_max:.2%}")
    all_avg = [(k == p["idx"], p["avg"][k]) for p in usable for k in range(3)]
    all_max = [(k == p["idx"], p["max"][k]) for p in usable for k in range(3)]
    print(
        f"  backing everything blindly: ROI@avg {roi(all_avg)[2]:+.1%},"
        f" ROI@best {roi(all_max)[2]:+.1%}"
    )


if __name__ == "__main__":
    main()
