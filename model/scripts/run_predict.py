"""Phase-1 prediction entry point: fit Dixon-Coles per competition, write predictions.

Run from model/:  uv run python scripts/run_predict.py

For each competition: fit on its FINISHED matches (recency-weighted), record a model_runs
row, then predict every upcoming SCHEDULED/TIMED match and upsert a predictions row with
the full score matrix and all three derived markets. Reads/writes Supabase only; the model
never touches football-data.org (HANDOVER.md §6, §9).
"""

from __future__ import annotations

import logging
import sys
from datetime import UTC, datetime

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.model.dixon_coles import (
    DEFAULT_XI,
    MODEL_VERSION,
    DixonColesModel,
    MatchResult,
)

logger = logging.getLogger("pitchodds.predict")

# Need at least this many finished matches to fit at all. Below COLD_START_FINISHED the fit
# is cold-start: we still predict (so the fixtures appear) but regularise hard with an L2
# ridge so a sparse tournament doesn't produce overconfident probabilities.
MIN_FINISHED_MATCHES = 20
COLD_START_FINISHED = 100
COLD_START_L2 = 3.0
UPCOMING_STATUSES = ("SCHEDULED", "TIMED")
_PAGE = 1000


def _parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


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


def predict_competition(db: Client, competition_id: int, ref_date: datetime) -> None:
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

    results = [
        MatchResult(
            home_team_id=m["home_team_id"],
            away_team_id=m["away_team_id"],
            home_goals=m["home_goals"],
            away_goals=m["away_goals"],
            utc_date=_parse_dt(m["utc_date"]),
        )
        for m in finished
    ]
    l2 = COLD_START_L2 if len(results) < COLD_START_FINISHED else 0.0
    model = DixonColesModel.fit(results, ref_date=ref_date, xi=DEFAULT_XI, l2=l2)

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
        pred = model.predict(m["home_team_id"], m["away_team_id"])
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
    for competition_id in sorted(competition_ids):
        predict_competition(db, competition_id, ref_date)


if __name__ == "__main__":
    main()
