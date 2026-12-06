"""Does filling the Understat gap with football-data.co.uk xG help or harm? Read-only.

Understat has been down since early November 2026 and `match_xg` holds nothing after
2026-09-19, so the shipped xG blend has been falling back to goals for every match since.
football-data.co.uk's 2026-27 season files carry xG (HxG/AxG) for the same leagues. This
walk-forward compares, for the leagues that ship an xG blend (data/xg_weights.json):

  A. what ships now: xG where `match_xg` has it, goals otherwise
  B. the same, with the files' xG filling matches that have none

Test matches are those played after the gap opened; every fit uses matches strictly before the
match predicted, with the shipped weight, decay and newcomer guard. Nothing is tuned.

Pre-registered rule: this restores an input the shipped model already uses, it is not a new
model. Fill the gap unless B is clearly worse (RPS up with z > +2). No hit-rate or accuracy
claim follows from a pass.

Run from model/:  uv run python scripts/experiment_fd_xg.py
"""

from __future__ import annotations

import json
import statistics
from datetime import UTC, datetime, timedelta
from pathlib import Path

from ingest_odds_history import _roster

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.runner import fetch_finished, fetch_match_xg, parse_dt
from pitchodds.ingest.oddshistory import CSV_DIVISIONS, crosswalk_xg, fetch_season_csv, season_code
from pitchodds.model.dixon_coles import MatchResult
from pitchodds.model.shipconfig import NEWCOMER_L2, competition_xi
from pitchodds.model.xg_blend import XgBlendModel

GAP_FROM = datetime(2026, 9, 20, tzinfo=UTC)
SEASON = 2026
REFIT_DAYS = 7
_XG_WEIGHTS = Path(__file__).resolve().parents[1] / "data" / "xg_weights.json"


def rps(f: list[float], idx: int) -> float:
    c1 = f[0] - (1.0 if idx == 0 else 0.0)
    c2 = c1 + f[1] - (1.0 if idx == 1 else 0.0)
    return (c1 * c1 + c2 * c2) / 2


def z_of(diffs: list[float]) -> float:
    if len(diffs) < 2:
        return 0.0
    return statistics.mean(diffs) / ((statistics.pstdev(diffs) or 1e-9) / len(diffs) ** 0.5)


def main() -> None:
    db = make_client(Settings.from_env())
    weights = {int(k): float(v) for k, v in json.loads(_XG_WEIGHTS.read_text()).items()}
    everything: list[tuple[float, float, float, float]] = []
    print("comp   n   filled |  RPS now   filled    diff     z  | O/U now   filled    diff")
    for cid, division in sorted(CSV_DIVISIONS.items()):
        w = weights.get(cid, 0.0)
        if w <= 0.0:
            continue
        rows = [r for r in fetch_finished(db, cid) if r["home_goals"] is not None]
        have = fetch_match_xg(db, [r["id"] for r in rows])
        season_rows = [r for r in rows if r["season_year"] == SEASON]
        text = fetch_season_csv(division, season_code(SEASON))
        if text is None:
            continue
        found, _, _ = crosswalk_xg(text, season_rows, _roster(db, season_rows))
        fill = {x.match_id: (x.xg_home, x.xg_away) for x in found if x.match_id not in have}

        def result(r: dict, xg: dict[int, tuple[float, float]]) -> MatchResult:
            xh, xa = xg.get(r["id"], (None, None))
            return MatchResult(
                r["home_team_id"],
                r["away_team_id"],
                r["home_goals"],
                r["away_goals"],
                parse_dt(r["utc_date"]),
                xg_home=xh,
                xg_away=xa,
            )

        arms = {"now": have, "filled": {**have, **fill}}
        models: dict[str, object] = {}
        fitted_at: datetime | None = None
        recs: list[tuple[float, float, float, float]] = []
        for r in rows:
            when = parse_dt(r["utc_date"])
            if when < GAP_FROM:
                continue
            if fitted_at is None or when - fitted_at >= timedelta(days=REFIT_DAYS):
                models = {
                    name: XgBlendModel.fit(
                        [result(t, xg) for t in rows if parse_dt(t["utc_date"]) < when],
                        ref_date=when,
                        xi=competition_xi(cid),
                        w=w,
                        newcomer_l2=NEWCOMER_L2,
                    )
                    for name, xg in arms.items()
                }
                fitted_at = when
            idx = (
                0
                if r["home_goals"] > r["away_goals"]
                else 1 if r["home_goals"] == r["away_goals"] else 2
            )
            over = 1.0 if r["home_goals"] + r["away_goals"] > 2 else 0.0
            scores = []
            for name in ("now", "filled"):
                mk = models[name].predict(r["home_team_id"], r["away_team_id"]).markets  # type: ignore[attr-defined]
                scores += [
                    rps([mk["p_home"], mk["p_draw"], mk["p_away"]], idx),
                    (mk["p_over_25"] - over) ** 2,
                ]
            recs.append((scores[0], scores[2], scores[1], scores[3]))
        everything += recs
        report(str(cid), recs, len(fill))
    report("ALL", everything, 0)


def report(label: str, recs: list[tuple[float, float, float, float]], filled: int) -> None:
    if not recs:
        return
    a = statistics.mean(r[0] for r in recs)
    b = statistics.mean(r[1] for r in recs)
    oa = statistics.mean(r[2] for r in recs)
    ob = statistics.mean(r[3] for r in recs)
    z = z_of([r[1] - r[0] for r in recs])
    print(
        f"{label:>4} {len(recs):4d} {filled:6d} | {a:.4f}  {b:.4f}  {b - a:+.4f} {z:+5.1f}  | "
        f"{oa:.4f}  {ob:.4f}  {ob - oa:+.4f}"
    )


if __name__ == "__main__":
    main()
