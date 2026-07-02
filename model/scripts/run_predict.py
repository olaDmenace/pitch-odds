"""Phase-1 prediction entry point: fit Dixon-Coles per competition, write predictions.

Run from model/:  uv run python scripts/run_predict.py

For each competition: fit on its FINISHED matches (recency-weighted), record a model_runs
row, then predict every upcoming SCHEDULED/TIMED match and upsert a predictions row with
the full score matrix and all three derived markets. Reads/writes Supabase only; the model
never touches football-data.org (HANDOVER.md §6, §9).
"""

from __future__ import annotations

import json
import logging
import math
import sys
from datetime import UTC, datetime
from pathlib import Path

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.eval.runner import fetch_match_xg
from pitchodds.model.dixon_coles import (
    DEFAULT_XI,
    MODEL_VERSION,
    DixonColesModel,
    MatchResult,
)
from pitchodds.model.national_prior import PRIOR_L2, build_prior, load_ratings
from pitchodds.model.xg_blend import XgBlendModel

# External national-team strength prior (World Football Elo). Empty for league teams, so building
# it per fit is a no-op there; for the data-starved World Cup / Euros it steers the cold-start fit.
_RATINGS = load_ratings(Path(__file__).resolve().parents[1] / "data" / "national_ratings.csv")

logger = logging.getLogger("pitchodds.predict")

# Per-competition goals<->xG blend weights, chosen by the pre-registered §6 experiment
# (scripts/experiment_xg.py -> data/xg_weights.json). Only competitions whose blend cleared the
# RPS + Brier gate carry w>0; everything else fits the plain Dixon-Coles control.
_XG_WEIGHTS = Path(__file__).resolve().parents[1] / "data" / "xg_weights.json"


def _load_xg_weights() -> dict[int, float]:
    if not _XG_WEIGHTS.exists():
        return {}
    raw = json.loads(_XG_WEIGHTS.read_text(encoding="utf-8"))
    return {int(k): float(v) for k, v in raw.items() if float(v) > 0.0}


# Need at least this many finished matches to fit at all. Below COLD_START_FINISHED the fit
# is cold-start: we still predict (so the fixtures appear) but regularise hard with an L2
# ridge so a sparse tournament doesn't produce overconfident probabilities.
MIN_FINISHED_MATCHES = 20
COLD_START_FINISHED = 100
COLD_START_L2 = 3.0
UPCOMING_STATUSES = ("SCHEDULED", "TIMED")
_PAGE = 1000

# Competitions played at neutral venues, where the "home" label is only seeding/scheduling — the
# fitted home advantage must not be applied to their fixtures (FIFA World Cup, UEFA Euros). The
# tournament simulator already zeroes home advantage for knockout ties; this does the same for the
# per-match predictions the fixtures and match pages read.
NEUTRAL_VENUE_COMPETITIONS = frozenset({2000, 2018})


def _parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _goal_baseline(results: list[MatchResult]) -> float:
    """log(mean goals per side) over the fit matches — the target the defence ridge shrinks the
    overall goal *level* toward, so a data-starved tournament fit keeps the real scoring rate
    instead of collapsing to exp(0)=1 goal/side. Leak-free: ``results`` are past matches only."""
    total = sum(r.home_goals + r.away_goals for r in results)
    return math.log(max(0.35, total / (2 * len(results))))


def _fetch_matches(db: Client, competition_id: int, statuses: tuple[str, ...]) -> list[dict]:
    """Fetch all matches for a competition in the given statuses, paging past PostgREST's
    1000-row default."""
    rows: list[dict] = []
    start = 0
    while True:
        page = (
            db.table("matches")
            .select("id, home_team_id, away_team_id, home_goals, away_goals, utc_date, status")
            .eq("competition_id", competition_id)
            .in_("status", list(statuses))
            .order("utc_date")
            .range(start, start + _PAGE - 1)
            .execute()
            .data
        )
        rows.extend(page)
        if len(page) < _PAGE:
            return rows
        start += _PAGE


def _prediction_row(match_id: int, model_run_id: int, pred) -> dict:
    mk = pred.markets
    return {
        "match_id": match_id,
        "model_run_id": model_run_id,
        "lambda_home": pred.lambda_home,
        "lambda_away": pred.lambda_away,
        "p_home": mk["p_home"],
        "p_draw": mk["p_draw"],
        "p_away": mk["p_away"],
        "p_over_25": mk["p_over_25"],
        "p_under_25": mk["p_under_25"],
        "p_btts_yes": mk["p_btts_yes"],
        "p_btts_no": mk["p_btts_no"],
        "score_matrix": pred.score_matrix.tolist(),
        "top_scores": mk["top_scores"],
    }


def predict_competition(
    db: Client, competition_id: int, ref_date: datetime, blend_w: float = 0.0
) -> None:
    finished = _fetch_matches(db, competition_id, ("FINISHED",))
    finished = [m for m in finished if m["home_goals"] is not None and m["away_goals"] is not None]

    if len(finished) < MIN_FINISHED_MATCHES:
        logger.warning(
            "Competition %d: only %d finished matches (<%d) — skipping (cold start)",
            competition_id,
            len(finished),
            MIN_FINISHED_MATCHES,
        )
        return

    # For an adopted competition, attach each training match's xG so the blend can fit on
    # w*xG + (1-w)*goals. Upcoming (unplayed) matches need no xG — predict() uses only strengths.
    xg = fetch_match_xg(db, [m["id"] for m in finished]) if blend_w > 0.0 else {}
    results = [
        MatchResult(
            home_team_id=m["home_team_id"],
            away_team_id=m["away_team_id"],
            home_goals=m["home_goals"],
            away_goals=m["away_goals"],
            utc_date=_parse_dt(m["utc_date"]),
            xg_home=xg.get(m["id"], (None, None))[0],
            xg_away=xg.get(m["id"], (None, None))[1],
        )
        for m in finished
    ]
    team_ids = sorted({r.home_team_id for r in results} | {r.away_team_id for r in results})
    prior = build_prior(_RATINGS, team_ids) if blend_w == 0.0 else {}
    if prior:
        l2 = PRIOR_L2
    elif len(results) < COLD_START_FINISHED:
        l2 = COLD_START_L2
    else:
        l2 = 0.0

    # Neutral-venue tournaments (WC/Euros): don't fit a spurious home advantage, and anchor the
    # ridge's goal-level target to the data's actual scoring rate (else it collapses to ~1/side and
    # Over/Under runs systematically low). Leagues keep home advantage and the default 0 baseline.
    neutral = competition_id in NEUTRAL_VENUE_COMPETITIONS
    baseline = _goal_baseline(results) if neutral else 0.0

    if blend_w > 0.0:
        n_xg = sum(1 for r in results if r.xg_home is not None)
        model = XgBlendModel.fit(results, ref_date=ref_date, xi=DEFAULT_XI, l2=l2, w=blend_w)
        logger.info(
            "Competition %d: xG blend w=%.2f (%d/%d training matches have xG)",
            competition_id,
            blend_w,
            n_xg,
            len(results),
        )
    else:
        if prior:
            logger.info(
                "Competition %d: national-team Elo prior on %d/%d teams (l2=%.1f)",
                competition_id,
                sum(1 for t in team_ids if t in _RATINGS),
                len(team_ids),
                l2,
            )
        model = DixonColesModel.fit(
            results,
            ref_date=ref_date,
            xi=DEFAULT_XI,
            l2=l2,
            prior=prior or None,
            neutral=neutral,
            baseline=baseline,
        )

    run = (
        db.table("model_runs")
        .insert(
            {
                "competition_id": competition_id,
                "model_version": MODEL_VERSION,
                "params": model.to_params(),
                "n_matches": len(results),
            }
        )
        .execute()
        .data[0]
    )
    model_run_id = run["id"]

    upcoming = _fetch_matches(db, competition_id, UPCOMING_STATUSES)
    rows, skipped = [], 0
    for m in upcoming:
        if not (model.knows_team(m["home_team_id"]) and model.knows_team(m["away_team_id"])):
            skipped += 1  # a team with no fitted history yet (cold start)
            continue
        pred = model.predict(m["home_team_id"], m["away_team_id"], neutral=neutral)
        rows.append(_prediction_row(m["id"], model_run_id, pred))

    upsert(db, "predictions", rows, on_conflict="match_id,model_run_id")
    logger.info(
        "Competition %d: fit %d matches (run %d); wrote %d predictions, skipped %d cold",
        competition_id,
        len(results),
        model_run_id,
        len(rows),
        skipped,
    )


def main() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    settings = Settings.from_env()
    db = make_client(settings)
    ref_date = datetime.now(UTC)

    all_ids = [c["id"] for c in db.table("competitions").select("id").execute().data]
    # Optional CLI args limit the run to specific competition ids (e.g. just the World Cup),
    # so re-predicting one competition doesn't regenerate every league's predictions.
    arg_ids = [int(a) for a in sys.argv[1:]]
    competition_ids = arg_ids or all_ids
    xg_weights = _load_xg_weights()
    for competition_id in sorted(competition_ids):
        predict_competition(db, competition_id, ref_date, xg_weights.get(competition_id, 0.0))


if __name__ == "__main__":
    main()
