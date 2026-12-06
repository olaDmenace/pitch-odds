"""Can shots stand in for xG? Offline walk-forward on the football-data.co.uk CSVs.

Why: Understat (our only xG source, top-5 leagues) has served a maintenance page since early
November 2026, and three shipped leagues (Championship, Eredivisie, Primeira Liga) never had xG
at all. The CSVs we already cache for odds also carry shots (HS/AS) and shots on target
(HST/AST) for every match, free and stable. This asks whether a shot-based proxy,

    proxy = a * shots_on_target + b * shots_off_target,

blended into the fit targets exactly as xG is (`XgBlendModel`, targets = w*proxy + (1-w)*goals),
beats the goals-only model.

Leak-free: (a, b) are fitted per league by least squares on the seasons BEFORE the test season
only, and every model is fitted on matches strictly before the match it predicts.

Pre-registered rule, the same as the xG experiment's: adopt the best w > 0 only if 1X2 RPS
improves by at least 0.001 and the O/U 2.5 Brier does not worsen by more than 0.0005.

Run from model/:  uv run python scripts/experiment_shots_proxy.py
"""

from __future__ import annotations

import csv
import statistics
from datetime import UTC, datetime, timedelta
from pathlib import Path

import numpy as np

from pitchodds.model.dixon_coles import DEFAULT_XI, MatchResult
from pitchodds.model.xg_blend import XgBlendModel

CACHE = Path(__file__).resolve().parents[1] / "data" / "odds_cache"
NEWCOMER_L2 = 5.0
MIN_TRAIN = 150
REFIT_DAYS = 7
WEIGHTS = (0.0, 0.25, 0.5, 0.75)
NO_XG_SOURCE = ("E1", "N1", "P1")  # leagues that never had Understat xG


def load_division(div: str) -> list[dict]:
    rows: list[dict] = []
    for path in sorted(CACHE.glob(f"{div}_*.csv")):
        with path.open(encoding="utf-8-sig", errors="replace") as fh:
            for r in csv.DictReader(fh):
                try:
                    d = datetime.strptime(r["Date"], "%d/%m/%Y").replace(tzinfo=UTC)
                    row = {
                        "div": div,
                        "season": path.stem.split("_")[1],
                        "date": d,
                        "home": r["HomeTeam"],
                        "away": r["AwayTeam"],
                        "hg": int(r["FTHG"]),
                        "ag": int(r["FTAG"]),
                    }
                except (KeyError, ValueError):
                    continue
                try:
                    row["shots"] = (
                        float(r["HS"]),
                        float(r["HST"]),
                        float(r["AS"]),
                        float(r["AST"]),
                    )
                except (KeyError, ValueError):
                    row["shots"] = None
                rows.append(row)
    rows.sort(key=lambda x: x["date"])
    return rows


def fit_coefficients(rows: list[dict]) -> tuple[float, float]:
    """Goals per shot on target and per shot off target, least squares through the origin."""
    x, y = [], []
    for r in rows:
        if r["shots"] is None:
            continue
        hs, hst, as_, ast = r["shots"]
        x += [[hst, max(hs - hst, 0.0)], [ast, max(as_ - ast, 0.0)]]
        y += [r["hg"], r["ag"]]
    coef, *_ = np.linalg.lstsq(np.array(x), np.array(y, dtype=float), rcond=None)
    return float(coef[0]), float(max(coef[1], 0.0))


def rps(f: list[float], idx: int) -> float:
    c1 = f[0] - (1.0 if idx == 0 else 0.0)
    c2 = c1 + f[1] - (1.0 if idx == 1 else 0.0)
    return (c1 * c1 + c2 * c2) / 2


def walk_forward(div: str) -> tuple[list[dict], tuple[float, float], float]:
    rows = load_division(div)
    test_season = rows[-1]["season"]
    a, b = fit_coefficients([r for r in rows if r["season"] != test_season])
    ids: dict[str, int] = {}
    for r in rows:
        for side in ("home", "away"):
            ids.setdefault(r[side], len(ids) + 1)

    def as_result(t: dict) -> MatchResult:
        if t["shots"] is None:
            return MatchResult(ids[t["home"]], ids[t["away"]], t["hg"], t["ag"], t["date"])
        hs, hst, as_, ast = t["shots"]
        return MatchResult(
            ids[t["home"]],
            ids[t["away"]],
            t["hg"],
            t["ag"],
            t["date"],
            xg_home=a * hst + b * max(hs - hst, 0.0),
            xg_away=a * ast + b * max(as_ - ast, 0.0),
        )

    covered = sum(r["shots"] is not None for r in rows) / len(rows)
    out: list[dict] = []
    models: dict[float, object] = {}
    fitted_at: datetime | None = None
    for r in rows:
        if r["season"] != test_season:
            continue
        if fitted_at is None or r["date"] - fitted_at >= timedelta(days=REFIT_DAYS):
            train = [as_result(t) for t in rows if t["date"] < r["date"]]  # strictly before
            if len(train) < MIN_TRAIN:
                continue
            models = {
                w: XgBlendModel.fit(
                    train, ref_date=r["date"], xi=DEFAULT_XI, w=w, newcomer_l2=NEWCOMER_L2
                )
                for w in WEIGHTS
            }
            fitted_at = r["date"]
        h, aw = ids[r["home"]], ids[r["away"]]
        if not all(m.knows_team(h) and m.knows_team(aw) for m in models.values()):  # type: ignore[attr-defined]
            continue
        idx = 0 if r["hg"] > r["ag"] else 1 if r["hg"] == r["ag"] else 2
        over = 1.0 if r["hg"] + r["ag"] > 2 else 0.0
        rec: dict = {"div": div}
        for w, m in models.items():
            mk = m.predict(h, aw).markets  # type: ignore[attr-defined]
            rec[w] = (
                rps([mk["p_home"], mk["p_draw"], mk["p_away"]], idx),
                (mk["p_over_25"] - over) ** 2,
            )
        out.append(rec)
    return out, (a, b), covered


def z_of(diffs: list[float]) -> float:
    if len(diffs) < 2:
        return 0.0
    se = (statistics.pstdev(diffs) or 1e-9) / (len(diffs) ** 0.5)
    return statistics.mean(diffs) / se


def report(label: str, recs: list[dict]) -> None:
    if not recs:
        return
    print(f"\n{label}  (n={len(recs)})")
    print("  w      RPS      vs w=0      z     O/U Brier   vs w=0")
    base_r = statistics.mean(r[0.0][0] for r in recs)
    base_o = statistics.mean(r[0.0][1] for r in recs)
    for w in WEIGHTS:
        rr = statistics.mean(r[w][0] for r in recs)
        oo = statistics.mean(r[w][1] for r in recs)
        z = z_of([r[w][0] - r[0.0][0] for r in recs]) if w else 0.0
        print(f"  {w:<5} {rr:.4f}  {rr - base_r:+.4f}  {z:+5.1f}    {oo:.4f}   {oo - base_o:+.4f}")


def main() -> None:
    divs = sorted({p.stem.split("_")[0] for p in CACHE.glob("*.csv")})
    everything: list[dict] = []
    for div in divs:
        recs, (a, b), covered = walk_forward(div)
        print(
            f"{div}: {len(recs)} test matches | goals per shot on target {a:.3f}, "
            f"off target {b:.3f} | shots present on {covered:.0%} of matches"
        )
        everything += recs
    report("ALL LEAGUES", everything)
    no_xg = [r for r in everything if r["div"] in NO_XG_SOURCE]
    report("Leagues with no xG source (E1, N1, P1)", no_xg)
    report(
        "Top-5 leagues (Understat down)", [r for r in everything if r["div"] not in NO_XG_SOURCE]
    )
    for div in divs:
        report(div, [r for r in everything if r["div"] == div])


if __name__ == "__main__":
    main()
