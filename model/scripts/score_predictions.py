"""Score live predictions against actual results (the public track record).

Run from model/:  uv run python scripts/score_predictions.py

For every match that has now FINISHED, take the prediction that was standing BEFORE kickoff
(latest prediction created before the match's utc_date — no leakage) and score it against the
final result, writing to prediction_scores. Idempotent (unique on match_id+model_run_id), so
it's safe to run after every ingest. Reads/writes Supabase only.

Egress discipline: this runs hourly, so it must never scan the whole predictions table
(60k+ rows and growing). It fetches predictions only for finished matches that don't have a
score yet — normally a handful per run. Once a match is scored no new pre-kickoff prediction
can appear for it (scoring only happens after kickoff), so filtering by match_id is safe.
"""

from __future__ import annotations

import logging
import os
from datetime import UTC, datetime, timedelta

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.eval.scoring import score_prediction

logger = logging.getLogger("pitchodds.scoring")

_PAGE = 1000
_CHUNK = 50

# A prediction only counts toward the live record if it was written within this window before
# kickoff. run_predict writes a row for every remaining fixture of the season, refreshed daily,
# so in normal running the scored row is hours old. When the pipeline was down for ten weeks
# (2026-09-21 to 2026-11-28) the only rows standing at kickoff were up to 110 days old: never
# refreshed, never shown on a working site. Those matches are no-calls, not calls.
MAX_PREDICTION_AGE = timedelta(days=7)

# Only matches that kicked off this recently are checked. Without a limit every run re-read
# every finished match in the table (about 10,000 rows) and then every prediction for the
# ones that can never be scored (history from before launch, no-calls from the outage):
# about 48,000 prediction rows per run, twenty runs a day, the largest single use of the
# Supabase egress quota (measured 2026-12-08). A match this old with no score is a no-call.
# RESCORE=1 and RESCORE_IDS ignore the limit.
SCORE_LOOKBACK = timedelta(days=30)


def _parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _scored_match_ids(db: Client) -> set[int]:
    """All match_ids that already have a score (paged past PostgREST's 1000-row cap)."""
    ids: set[int] = set()
    start = 0
    while True:
        page = (
            db.table("prediction_scores")
            .select("match_id")
            .order("match_id")
            .range(start, start + _PAGE - 1)
            .execute()
            .data
        )
        ids.update(r["match_id"] for r in page)
        if len(page) < _PAGE:
            return ids
        start += _PAGE


def _finished_unscored(
    db: Client,
    scored: set[int],
    since: datetime | None = None,
    only_ids: list[int] | None = None,
) -> dict[int, dict]:
    """Finished matches with a result that don't have a score row yet.

    `since` limits the scan to matches that kicked off at or after it; `only_ids` limits it
    to those matches whatever their date.
    """
    out: dict[int, dict] = {}
    start = 0
    while True:
        query = (
            db.table("matches")
            .select("id, competition_id, utc_date, status, home_goals, away_goals")
            .eq("status", "FINISHED")
        )
        if since is not None:
            query = query.gte("utc_date", since.isoformat())
        if only_ids is not None:
            query = query.in_("id", only_ids)
        page = query.order("id").range(start, start + _PAGE - 1).execute().data
        for m in page:
            if (
                m["id"] not in scored
                and m["home_goals"] is not None
                and m["away_goals"] is not None
            ):
                out[m["id"]] = m
        if len(page) < _PAGE:
            return out
        start += _PAGE


def _predictions_for(db: Client, finished: dict[int, dict]) -> list[dict]:
    """Predictions that could be the standing one for these matches (chunked, paged).

    Nothing written more than MAX_PREDICTION_AGE before a chunk's earliest kickoff can be
    chosen, so it is not fetched.
    """
    rows: list[dict] = []
    match_ids = sorted(finished)
    for i in range(0, len(match_ids), _CHUNK):
        chunk = match_ids[i : i + _CHUNK]
        earliest = min(_parse_dt(finished[m]["utc_date"]) for m in chunk)
        start = 0
        while True:
            page = (
                db.table("predictions")
                .select(
                    "match_id, model_run_id, created_at, "
                    "p_home, p_draw, p_away, p_over_25, p_btts_yes, top_scores"
                )
                .in_("match_id", chunk)
                .gte("created_at", (earliest - MAX_PREDICTION_AGE).isoformat())
                .order("created_at", desc=True)
                .range(start, start + _PAGE - 1)
                .execute()
                .data
            )
            rows.extend(page)
            if len(page) < _PAGE:
                break
            start += _PAGE
    return rows


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    db = make_client(Settings.from_env())

    # RESCORE=1 re-scores every resolved prediction (upsert overwrites), needed after a change to
    # the scoring definition. The scheduled run leaves it unset and only scores newly-resolved
    # matches — which keeps the hourly egress at kilobytes instead of the full predictions table.
    # RESCORE_IDS=537415,537418 re-scores just those matches (same upsert), for when a handful
    # of stored results were corrected - e.g. the cup ties first stored with extra-time goals.
    rescore = os.getenv("RESCORE") == "1"
    scored = set() if rescore else _scored_match_ids(db)
    rescore_ids = sorted({int(x) for x in os.getenv("RESCORE_IDS", "").split(",") if x.strip()})
    scored -= set(rescore_ids)

    since = None if rescore else datetime.now(UTC) - SCORE_LOOKBACK
    finished = _finished_unscored(db, scored, since=since)
    if rescore_ids:
        finished.update(_finished_unscored(db, scored, only_ids=rescore_ids))
    if not finished:
        logger.info("No newly-resolved matches to score (%d already scored).", len(scored))
        return
    preds = _predictions_for(db, finished)

    # For each finished match, keep the latest prediction made BEFORE kickoff (no leakage).
    chosen: dict[int, dict] = {}
    for p in preds:
        m = finished.get(p["match_id"])
        if m is None:
            continue
        created, kickoff = _parse_dt(p["created_at"]), _parse_dt(m["utc_date"])
        if created >= kickoff or kickoff - created > MAX_PREDICTION_AGE:
            continue
        cur = chosen.get(p["match_id"])
        if cur is None or _parse_dt(p["created_at"]) > _parse_dt(cur["created_at"]):
            chosen[p["match_id"]] = p

    rows = []
    for match_id, p in chosen.items():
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
