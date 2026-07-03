"""Phase-3 reasoning entry point: write grounded explanations into predictions.reasoning.

Run from model/:  uv run python scripts/run_reasoning.py [limit]

For each prediction missing reasoning, gather the fixture's facts (the model's own numbers
plus last-5 form and head-to-head, all from Supabase), ask Claude for a short grounded
explanation, and write it back. Reads/writes Supabase + calls Anthropic only — never the
football-data API or the model (HANDOVER.md §8, §9).

Model defaults to Haiku for cost; override the whole job with REASONING_MODEL=claude-sonnet-4-6
(or any valid model id) without touching code.
"""

from __future__ import annotations

import logging
import os
import sys

import anthropic
from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.reasoning.explain import MODEL, FixtureFacts, generate
from pitchodds.reasoning.facts import form_from_matches, h2h_lines

logger = logging.getLogger("pitchodds.reasoning")

REASONING_MODEL = os.getenv("REASONING_MODEL", MODEL)
_FORM_N = 5


_PAGE = 1000


def _team_names(db: Client) -> dict[int, str]:
    # Page past PostgREST's 1000-row default: a truncated map would silently put numeric team
    # ids into the generated explanations once total teams pass 1000 — a quiet quality bug on
    # the exact "shown reasoning" value proposition.
    out: dict[int, str] = {}
    start = 0
    while True:
        rows = (
            db.table("teams")
            .select("id, name")
            .order("id")
            .range(start, start + _PAGE - 1)
            .execute()
            .data
        )
        out.update({r["id"]: r["name"] for r in rows})
        if len(rows) < _PAGE:
            return out
        start += _PAGE


def _recent_form(db: Client, competition_id: int, team_id: int, before: str) -> list[str]:
    rows = (
        db.table("matches")
        .select("home_team_id, home_goals, away_goals")
        .eq("competition_id", competition_id)
        .eq("status", "FINISHED")
        .lt("utc_date", before)
        .or_(f"home_team_id.eq.{team_id},away_team_id.eq.{team_id}")
        .order("utc_date", desc=True)
        .limit(_FORM_N)
        .execute()
        .data
    )
    return form_from_matches(rows, team_id, limit=_FORM_N)


def _h2h(db: Client, home_id: int, away_id: int, before: str, names: dict[int, str]) -> list[str]:
    rows = (
        db.table("matches")
        .select("home_team_id, away_team_id, home_goals, away_goals")
        .eq("status", "FINISHED")
        .lt("utc_date", before)
        .or_(
            f"and(home_team_id.eq.{home_id},away_team_id.eq.{away_id}),"
            f"and(home_team_id.eq.{away_id},away_team_id.eq.{home_id})"
        )
        .order("utc_date", desc=True)
        .limit(_FORM_N)
        .execute()
        .data
    )
    return h2h_lines(rows, names, limit=_FORM_N)


def _facts_for(db: Client, pred: dict, names: dict[int, str]) -> FixtureFacts:
    match = (
        db.table("matches")
        .select("competition_id, home_team_id, away_team_id, utc_date")
        .eq("id", pred["match_id"])
        .single()
        .execute()
        .data
    )
    comp = (
        db.table("competitions")
        .select("name")
        .eq("id", match["competition_id"])
        .single()
        .execute()
        .data
    )
    home_id, away_id, when = match["home_team_id"], match["away_team_id"], match["utc_date"]
    return FixtureFacts(
        competition=comp["name"],
        home_team=names.get(home_id, str(home_id)),
        away_team=names.get(away_id, str(away_id)),
        lambda_home=pred["lambda_home"],
        lambda_away=pred["lambda_away"],
        p_home=pred["p_home"],
        p_draw=pred["p_draw"],
        p_away=pred["p_away"],
        p_over_25=pred["p_over_25"],
        p_btts_yes=pred["p_btts_yes"],
        home_form=_recent_form(db, match["competition_id"], home_id, when),
        away_form=_recent_form(db, match["competition_id"], away_id, when),
        h2h=_h2h(db, home_id, away_id, when, names),
    )


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else 1000

    settings = Settings.from_env()
    db = make_client(settings)
    llm = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY from the environment
    names = _team_names(db)

    # Newest first: every re-predict creates fresh prediction rows, so the unexplained set
    # accumulates across runs. Highest id == latest run, which is what the site shows — explain
    # those before older, superseded predictions no page reads.
    pending = (
        db.table("predictions")
        .select(
            "id, match_id, lambda_home, lambda_away, p_home, p_draw, p_away, "
            "p_over_25, p_btts_yes"
        )
        .is_("reasoning", "null")
        .order("id", desc=True)
        .limit(limit)
        .execute()
        .data
    )
    logger.info("Found %d predictions needing reasoning (model=%s)", len(pending), REASONING_MODEL)

    total_in = total_out = done = failed = 0
    for pred in pending:
        # Isolate each fixture: a transient network/API blip on one must not abort the batch.
        # The job is data-idempotent (only reasoning IS NULL), so a re-run picks up the rest.
        try:
            facts = _facts_for(db, pred, names)
            result = generate(llm, facts, model=REASONING_MODEL)
            db.table("predictions").update({"reasoning": result.text}).eq(
                "id", pred["id"]
            ).execute()
        except Exception as exc:  # noqa: BLE001 — resilience over precision for a batch job
            failed += 1
            logger.warning("match %s: skipped after error: %s", pred["match_id"], exc)
            continue
        done += 1
        total_in += result.input_tokens
        total_out += result.output_tokens
        logger.info(
            "match %s: %d in / %d out tokens — %s",
            pred["match_id"],
            result.input_tokens,
            result.output_tokens,
            result.text[:80].replace("\n", " "),
        )

    logger.info(
        "Done: %d written, %d failed; %d input + %d output tokens total",
        done,
        failed,
        total_in,
        total_out,
    )

    # Alert when the run is failing at scale, not just when it fails completely. A sustained
    # partial outage (e.g. the API degrading for the tail of a batch) used to be invisible:
    # only "all failed" exited non-zero. Majority-failed now trips the pipeline alert too,
    # while a handful of isolated per-fixture blips (retried next run) stays quiet.
    if pending and failed > done:
        raise SystemExit(
            f"Reasoning failed for {failed}/{done + failed} attempted predictions — "
            "check the Anthropic key/credit"
        )


if __name__ == "__main__":
    main()
