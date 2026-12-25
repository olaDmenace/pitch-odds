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
from pitchodds.reasoning.explain import ANGLES, MODEL, FixtureFacts, account_failure, generate
from pitchodds.reasoning.facts import form_from_matches, h2h_lines
from pitchodds.reasoning.reuse import display_key

logger = logging.getLogger("pitchodds.reasoning")

REASONING_MODEL = os.getenv("REASONING_MODEL", MODEL)
# Exit code for "the Anthropic account has no credit". pipeline.yml reports it as a warning,
# not a failed run: it is the account's state, and nothing in the run can fix it.
CREDIT_EXIT = 3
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


def _reusable_reasoning(db: Client, pred: dict) -> str | None:
    """The newest older explanation for this match, if its displayed numbers are identical.

    Daily re-predicts create a fresh row per match; when the fit barely moved (off-season league,
    no new results) the numbers round to the same display values and the previous text is still
    exactly correct — carry it forward instead of paying for a regeneration. When the numbers DID
    move (a team played, strengths shifted), the key differs and we generate fresh text. Form/H2H
    staleness rides along: form only changes when a team plays, which also shifts the fit."""
    rows = (
        db.table("predictions")
        .select(
            "reasoning, lambda_home, lambda_away, p_home, p_draw, p_away, p_over_25, p_btts_yes"
        )
        .eq("match_id", pred["match_id"])
        .not_.is_("reasoning", "null")
        .lt("id", pred["id"])
        .order("id", desc=True)
        .limit(1)
        .execute()
        .data
    )
    if rows and display_key(rows[0]) == display_key(pred):
        return rows[0]["reasoning"]
    return None


_PRED_FIELDS = (
    "id, match_id, reasoning, lambda_home, lambda_away, p_home, p_draw, p_away, "
    "p_over_25, p_btts_yes"
)


def _visible_pending(db: Client, limit: int) -> list[dict]:
    """The predictions a reader can actually see that lack an explanation: the LATEST prediction
    row per upcoming match. Selecting "newest N null rows" instead would waste the budget on
    superseded rows — run_predict writes a row for EVERY upcoming match every day (thousands per
    run, whole remaining seasons), so blind recency doesn't even cover one run and matches months
    out crowd out this weekend's. Soonest kickoff first, so imminent fixtures are explained even
    when the budget runs out."""
    upcoming: list[dict] = []
    start = 0
    while True:
        page = (
            db.table("matches")
            .select("id, utc_date")
            .in_("status", ["SCHEDULED", "TIMED"])
            .order("utc_date")
            .range(start, start + _PAGE - 1)
            .execute()
            .data
        )
        upcoming.extend(page)
        if len(page) < _PAGE:
            break
        start += _PAGE

    order = {m["id"]: i for i, m in enumerate(upcoming)}  # kickoff order
    latest: dict[int, dict] = {}
    ids = [m["id"] for m in upcoming]
    for i in range(0, len(ids), 200):
        chunk = ids[i : i + 200]
        start = 0
        seen: set[int] = set()
        while True:
            rows = (
                db.table("predictions")
                .select(_PRED_FIELDS)
                .in_("match_id", chunk)
                .order("id", desc=True)
                .range(start, start + _PAGE - 1)
                .execute()
                .data
            )
            for p in rows:
                if p["match_id"] not in seen:
                    seen.add(p["match_id"])
                    latest[p["match_id"]] = p
            if len(rows) < _PAGE or len(seen) == len(chunk):
                break
            start += _PAGE

    pending = [p for p in latest.values() if p["reasoning"] is None]
    pending.sort(key=lambda p: order.get(p["match_id"], 1 << 30))
    return pending[:limit]


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else 1000

    settings = Settings.from_env()
    db = make_client(settings)
    llm = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY from the environment
    names = _team_names(db)

    pending = _visible_pending(db, limit)
    logger.info("Found %d predictions needing reasoning (model=%s)", len(pending), REASONING_MODEL)

    total_in = total_out = generated = reused = failed = unwritten = 0
    blocked: str | None = None  # "credit" | "auth" once the account itself refuses us
    for pred in pending:
        # Isolate each fixture: a transient network/API blip on one must not abort the batch.
        # The job is data-idempotent (only reasoning IS NULL), so a re-run picks up the rest.
        try:
            # Free path first: carry the previous explanation forward when the displayed
            # numbers are identical — no Anthropic call, no cost, text still exactly grounded.
            prior_text = _reusable_reasoning(db, pred)
            if prior_text is not None:
                db.table("predictions").update({"reasoning": prior_text}).eq(
                    "id", pred["id"]
                ).execute()
                reused += 1
                continue
            if blocked is not None:
                # The account is refusing every call. Carry-forwards above are free and keep
                # going; a new text has to wait for the next run.
                unwritten += 1
                continue

            facts = _facts_for(db, pred, names)
            # Deterministic per fixture: neighbouring matches open differently, and a reused
            # text stays coherent with the angle it was originally written from.
            angle = ANGLES[pred["match_id"] % len(ANGLES)]
            result = generate(llm, facts, model=REASONING_MODEL, angle=angle)
            db.table("predictions").update({"reasoning": result.text}).eq(
                "id", pred["id"]
            ).execute()
        except Exception as exc:  # noqa: BLE001 — resilience over precision for a batch job
            blocked = account_failure(exc)
            if blocked is not None:
                unwritten += 1
                logger.error("Anthropic refused the request (%s): %s", blocked, exc)
                logger.error("No further requests this run; reusable texts still carry over.")
                continue
            failed += 1
            logger.warning("match %s: skipped after error: %s", pred["match_id"], exc)
            continue
        generated += 1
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
        "Done: %d generated + %d reused = %d written, %d failed, %d left without a text; "
        "%d input + %d output tokens total",
        generated,
        reused,
        generated + reused,
        failed,
        unwritten,
        total_in,
        total_out,
    )

    # Alert when GENERATION is failing at scale (credit/key/API trouble). Reused explanations
    # are free carry-forwards and say nothing about the API's health, so they don't count in
    # either pan of the scale — otherwise a broken key could hide behind a high-reuse day.
    # The >=3 floor keeps one-off transient blips (retried next run anyway) from paging.
    if blocked == "credit":
        logger.error(
            "The Anthropic account has no credit: %d fixtures have no write-up. "
            "Top up the balance and the next run fills them in.",
            unwritten,
        )
        sys.exit(CREDIT_EXIT)
    if blocked == "auth":
        raise SystemExit(
            f"Anthropic rejected the API key; {unwritten} fixtures have no write-up. "
            "Check the ANTHROPIC_API_KEY secret."
        )
    if pending and failed > generated and failed >= 3:
        raise SystemExit(
            f"Reasoning generation failed for {failed}/{generated + failed} attempts — "
            "check the Anthropic key/credit"
        )


if __name__ == "__main__":
    main()
