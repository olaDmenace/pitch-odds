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
import sys
from datetime import UTC, datetime
from pathlib import Path

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.eval.runner import fetch_match_xg
from pitchodds.model.dixon_coles import (
    MODEL_VERSION,
    DixonColesModel,
    MatchResult,
)
from pitchodds.model.market import blend_prediction, consensus_view
from pitchodds.model.national_prior import load_ratings
from pitchodds.model.shipconfig import fit_kwargs, market_blend_w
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


# Need at least this many finished matches to fit at all. The cold-start ridge / prior / neutral
# handling below this lives in pitchodds.model.shipconfig — the single source of truth shared with
# the calibration gate, so the backtest provably evaluates the same model we ship.
MIN_FINISHED_MATCHES = 20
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


def _fetch_odds(db: Client, match_ids: list[int]) -> dict[int, list[dict]]:
    """Captured bookmaker prices for the given fixtures, grouped by match. Best-effort: odds
    are an input that sharpens a prediction, never a reason to fail the run - on any error the
    affected fixtures simply ship the pure model."""
    by_match: dict[int, list[dict]] = {}
    for i in range(0, len(match_ids), 50):
        try:
            rows = (
                db.table("odds")
                .select("match_id, bookmaker, market, captured_at, home, draw, away, over, under")
                .in_("match_id", match_ids[i : i + 50])
                .order("captured_at", desc=True)
                .limit(5000)
                .execute()
                .data
            )
        except Exception:  # noqa: BLE001 - see docstring
            logger.warning("Odds fetch failed for a batch; those fixtures ship the pure model")
            continue
        for r in rows:
            by_match.setdefault(r["match_id"], []).append(r)
    return by_match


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
    # The ridge / Elo prior / neutral-venue configuration comes from shipconfig — shared with the
    # calibration gate so the backtest provably evaluates the model that ships from here.
    kwargs = fit_kwargs(competition_id, results, _RATINGS)
    neutral = kwargs["neutral"]
    blend_market_w = market_blend_w()

    if blend_w > 0.0:
        n_xg = sum(1 for r in results if r.xg_home is not None)
        model = XgBlendModel.fit(
            results,
            ref_date=ref_date,
            xi=kwargs["xi"],
            l2=kwargs["l2"],
            w=blend_w,
            newcomer_l2=kwargs.get("newcomer_l2", 0.0),
        )
        logger.info(
            "Competition %d: xG blend w=%.2f (%d/%d training matches have xG)",
            competition_id,
            blend_w,
            n_xg,
            len(results),
        )
    else:
        if kwargs["prior"]:
            logger.info(
                "Competition %d: national-team Elo prior on %d/%d teams (l2=%.1f)",
                competition_id,
                sum(1 for t in kwargs["prior"] if t in _RATINGS),
                len(kwargs["prior"]),
                kwargs["l2"],
            )
        model = DixonColesModel.fit(results, ref_date=ref_date, **kwargs)

    run = (
        db.table("model_runs")
        .insert(
            {
                "competition_id": competition_id,
                "model_version": MODEL_VERSION,
                # market_blend_w records what shipped: which fixtures were blended depends on
                # which had a captured price at run time (logged below).
                "params": {**model.to_params(), "market_blend_w": blend_market_w},
                "n_matches": len(results),
            }
        )
        .execute()
        .data[0]
    )
    model_run_id = run["id"]

    upcoming = _fetch_matches(db, competition_id, UPCOMING_STATUSES)
    odds = _fetch_odds(db, [m["id"] for m in upcoming]) if blend_market_w > 0.0 else {}
    rows, debuts, blended = [], 0, 0
    for m in upcoming:
        # Unknown teams (promoted clubs before their first finished match here) predict via
        # the league-average debut fallback rather than being skipped — a skipped match is
        # an invisible match across the whole product (2026-08-22: Hull vs Man United).
        if not (model.knows_team(m["home_team_id"]) and model.knows_team(m["away_team_id"])):
            debuts += 1
        pred = model.predict(m["home_team_id"], m["away_team_id"], neutral=neutral)
        view = consensus_view(odds.get(m["id"], []))
        if view is not None:
            pred = blend_prediction(pred, view, blend_market_w, model.rho, model.max_goals)
            blended += 1
        rows.append(_prediction_row(m["id"], model_run_id, pred))

    upsert(db, "predictions", rows, on_conflict="match_id,model_run_id")
    logger.info(
        "Competition %d: fit %d matches (run %d); wrote %d predictions (%d with debut teams;"
        " %d blended with market prices at w=%.2f)",
        competition_id,
        len(results),
        model_run_id,
        len(rows),
        debuts,
        blended,
        blend_market_w,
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
