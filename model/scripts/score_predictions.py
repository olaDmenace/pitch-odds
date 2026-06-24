"""Score live predictions against actual results (the public track record).

Run from model/:  uv run python scripts/score_predictions.py

For every match that has now FINISHED, take the prediction that was standing BEFORE kickoff
(latest prediction created before the match's utc_date — no leakage) and score it against the
final result, writing to prediction_scores. Idempotent (unique on match_id+model_run_id), so
it's safe to run after every ingest. Reads/writes Supabase only.
"""

from __future__ import annotations

import logging
import os
from datetime import datetime

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.eval.scoring import score_prediction

logger = logging.getLogger("pitchodds.scoring")

_PAGE = 1000
_CHUNK = 200


def _parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _all_predictions(db: Client) -> list[dict]:
    rows: list[dict] = []
    start = 0
    while True:
        page = (
            db.table("predictions")
            .select(
                "match_id, model_run_id, created_at, p_home, p_draw, p_away, p_over_25, p_btts_yes"
            )
            .order("created_at", desc=True)
            .range(start, start + _PAGE - 1)
            .execute()
            .data
        )
        rows.extend(page)
        if len(page) < _PAGE:
            return rows
        start += _PAGE


def _finished_matches(db: Client, match_ids: list[int]) -> dict[int, dict]:
    out: dict[int, dict] = {}
    for i in range(0, len(match_ids), _CHUNK):
        chunk = match_ids[i : i + _CHUNK]
        rows = (
            db.table("matches")
            .select("id, competition_id, utc_date, status, home_goals, away_goals")
            .in_("id", chunk)
            .eq("status", "FINISHED")
            .execute()
            .data
        )
        for m in rows:
            if m["home_goals"] is not None and m["away_goals"] is not None:
                out[m["id"]] = m
    return out


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    db = make_client(Settings.from_env())

    # RESCORE=1 re-scores every resolved prediction (upsert overwrites), needed after a change to
    # the scoring definition. The daily run leaves it unset and only scores newly-resolved matches.
    rescore = os.getenv("RESCORE") == "1"
    scored = (
        set()
        if rescore
        else {
            (r["match_id"], r["model_run_id"])
            for r in db.table("prediction_scores").select("match_id, model_run_id").execute().data
        }
    )

    preds = _all_predictions(db)
    finished = _finished_matches(db, sorted({p["match_id"] for p in preds}))

    # For each finished match, keep the latest prediction made BEFORE kickoff (no leakage).
    chosen: dict[int, dict] = {}
    for p in preds:  # already ordered created_at desc
        m = finished.get(p["match_id"])
        if not m or p["match_id"] in chosen:
            continue
        if _parse_dt(p["created_at"]) < _parse_dt(m["utc_date"]):
            chosen[p["match_id"]] = p

    rows = []
    for match_id, p in chosen.items():
        if (match_id, p["model_run_id"]) in scored:
            continue
        m = finished[match_id]
        s = score_prediction(p, m["home_goals"], m["away_goals"])
        rows.append(
            {
                "match_id": match_id,
                "model_run_id": p["model_run_id"],
                "competition_id": m["competition_id"],
                "utc_date": m["utc_date"],
                "p_home": p["p_home"],
                "p_draw": p["p_draw"],
                "p_away": p["p_away"],
                "p_over_25": p["p_over_25"],
                "p_btts_yes": p["p_btts_yes"],
                "home_goals": m["home_goals"],
                "away_goals": m["away_goals"],
                **s,
            }
        )

    upsert(db, "prediction_scores", rows, on_conflict="match_id,model_run_id")
    logger.info(
        "Scored %d newly-resolved predictions (%d already scored, %d resolved w/ pre-match pick)",
        len(rows),
        len(scored),
        len(chosen),
    )


if __name__ == "__main__":
    main()
