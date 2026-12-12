"""Build and settle the Daily Slips (the honest accumulator).

Run from model/:  uv run python scripts/build_slips.py [mode]   (mode: build | settle)

build  — once per day (daily pipeline): assemble 3x/5x slips (up to two per tier) from
         the model's most confident calls on the next 24h slate, with the model's probability of
         the whole slip landing. A slip already built for today is never rebuilt — the published
         slip is immutable (odds move; the record must reflect what was actually published).
settle — hourly (refresh job): resolve pending slips against finished results. One lost leg
         loses the slip. A leg whose match was not played is void and the slip settles on the
         rest at reduced odds. Wins AND losses land in the public record.

Requires bookmaker odds in the odds table (capture_odds.py) — no odds, no slips, and that's
logged rather than faked.
"""

from __future__ import annotations

import logging
import statistics
import sys
from datetime import UTC, datetime, timedelta

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.slips import (
    BANKER_TARGET,
    CALL_MIN_PROB,
    CALL_TARGET,
    TARGETS,
    best_available,
    build_banker,
    build_call_of_the_day,
    build_spread_tiers,
    count_matches,
    day_is_closed,
    leg_candidates,
    resettle_patch,
    split_overshoots,
    void_ids,
)

logger = logging.getLogger("pitchodds.slips")


def _consensus_odds(db: Client, match_ids: list[int]) -> dict[int, dict[str, float]]:
    """{match_id: {outcome: median decimal odds}} from each book's latest snapshot."""
    out: dict[int, dict[str, list[float]]] = {}
    for i in range(0, len(match_ids), 50):
        chunk = match_ids[i : i + 50]
        rows = (
            db.table("odds")
            .select(
                "match_id, bookmaker, market, captured_at, home, draw, away, over, under, yes, no"
            )
            .in_("match_id", chunk)
            .order("captured_at", desc=True)
            .limit(2000)
            .execute()
            .data
        )
        latest: dict[tuple[int, str, str], dict] = {}
        for r in rows:  # ordered desc — first seen per (match, book, market) is the latest
            latest.setdefault((r["match_id"], r["bookmaker"], r["market"]), r)
        for r in latest.values():
            slot = out.setdefault(r["match_id"], {})
            for key in ("home", "draw", "away", "over", "under", "yes", "no"):
                if r.get(key):
                    slot.setdefault(key, []).append(float(r[key]))
    return {
        mid: {k: round(statistics.median(v), 2) for k, v in outcomes.items()}
        for mid, outcomes in out.items()
    }


def _build(db: Client) -> None:
    today = datetime.now(UTC).date().isoformat()
    already = (
        db.table("daily_slips")
        .select("target_odds, legs, created_at")
        .eq("slip_date", today)
        .execute()
        .data
    )
    existing = {r["target_odds"] for r in already}
    first = min((r["created_at"] for r in already if r.get("created_at")), default=None)
    if day_is_closed(first, datetime.now(UTC)):
        logger.info("Today's slips were published hours ago; a late run adds none.")
        return
    # A tier counts as built once its first variant exists (slips are immutable per day).
    missing = [t for t in TARGETS if t not in existing]
    want_banker = BANKER_TARGET not in existing
    want_call = CALL_TARGET not in existing
    if not missing and not want_banker and not want_call:
        logger.info("Slips for %s already built — leaving them untouched.", today)
        return

    now = datetime.now(UTC)
    matches = (
        db.table("matches")
        .select("id, utc_date")
        .in_("status", ["SCHEDULED", "TIMED"])
        .gte("utc_date", now.isoformat())
        .lte("utc_date", (now + timedelta(hours=24)).isoformat())
        .order("utc_date")
        .limit(200)
        .execute()
        .data
    )
    if not matches:
        logger.info("No fixtures in the next 24h — no slips today.")
        return
    ids = [m["id"] for m in matches]

    preds = (
        db.table("predictions")
        .select("match_id, created_at, p_home, p_draw, p_away, p_over_25, p_btts_yes")
        .in_("match_id", ids)
        .order("created_at", desc=True)
        .limit(2000)
        .execute()
        .data
    )
    latest_pred: dict[int, dict] = {}
    for p in preds:
        latest_pred.setdefault(p["match_id"], p)

    odds = _consensus_odds(db, ids)
    candidates = []
    for m in matches:
        pred = latest_pred.get(m["id"])
        book = odds.get(m["id"])
        if pred and book:
            candidates.extend(leg_candidates(m, pred, book))
    logger.info(
        "%d fixtures, %d with model+odds, %d candidate legs.",
        len(matches),
        len(odds.keys() & latest_pred.keys()),
        len(candidates),
    )

    # Spread rule (slips.MAX_SLIPS_PER_MATCH): no match in more than two of the day's slips.
    # The Call of the Day and The Banker are the day's strongest calls and choose first, so
    # they are worked out here and written further down; the tier slips then build around
    # them. Slips published by an earlier run today count too.
    call = build_call_of_the_day(candidates) if want_call else None
    banker = build_banker(candidates) if want_banker else None
    usage = count_matches([*already, *(s for s in (call, banker) if s is not None)])

    # A thin slate can make two tiers resolve to the same legs (the 3x and the 5x were
    # byte-identical on 2026-09-02 and 2026-09-06); build_spread_tiers publishes each distinct
    # slip once, under the first tier that built it.
    tier_slips = build_spread_tiers(candidates, missing, usage)
    for target in missing:
        if not any(s["target_odds"] == target for s in tier_slips):
            logger.info("Slate can't honestly reach %sx combined odds today — skipping.", target)
    rows = [{"slip_date": today, **slip} for slip in tier_slips]

    # Overshoot cap: a tier slip that closed more than 25% over its target goes out as "Best
    # of the day" at its real odds instead (see slips.OVERSHOOT_CAP). Not when a best-of-the-day
    # slip already exists from an earlier run today: published slips are immutable.
    rows, relabelled = split_overshoots(rows)
    for slip in relabelled:
        logger.info(
            "Slip closed at %.2fx, over the cap for its tier: published as best of the day.",
            slip["combined_odds"],
        )
    if 0 not in existing:
        rows.extend(relabelled)

    # Thin-slate fallback: when NO free-tier target was reachable today (and none exists from
    # an earlier run), publish the best honest slip the slate allows at its real combined odds.
    # The Banker doesn't count here — it's a different product tier, not a target substitute.
    if not rows and not (existing - {BANKER_TARGET}):
        best = best_available(candidates)
        if best is not None:
            logger.info("Thin slate — best-available slip at %.2fx.", best["combined_odds"])
            best["variant"] = 1
            rows.append({"slip_date": today, **best})

    if rows:
        # ignore_duplicates: never overwrite a published slip.
        db.table("daily_slips").upsert(
            rows,
            on_conflict="slip_date,target_odds,variant",
            ignore_duplicates=True,
            returning="minimal",
        ).execute()

    # The Banker (Pro tier): two >=72% legs, above-coin-flip probability. Independent of the
    # free targets — built whenever the slate is strong enough, skipped honestly (never
    # diluted) when it isn't. Written in its own upsert so a Banker-side failure can never
    # take the free slips down with it.
    if want_banker:
        if banker is None:
            logger.info("No two legs strong enough for a Banker today — skipping, not diluting.")
        else:
            try:
                db.table("daily_slips").upsert(
                    [{"slip_date": today, **banker}],
                    on_conflict="slip_date,target_odds,variant",
                    ignore_duplicates=True,
                    returning="minimal",
                ).execute()
                rows.append({"slip_date": today, **banker})
                logger.info(
                    "Banker built: %.2fx, model %.0f%%.",
                    banker["combined_odds"],
                    banker["model_prob"] * 100,
                )
            except Exception as exc:  # noqa: BLE001 — free slips must survive a Banker failure
                logger.error("Banker write failed (migration 0026 applied?): %s", exc)

    # Call of the Day: one leg, the model's strongest call. Free and public while pending —
    # it is the daily habit and the proof that the model is right most days. Its own upsert
    # for the same reason as the Banker's: no tier may take another down with it.
    if want_call:
        if call is None:
            logger.info(
                "No leg at >=%.0f%% today — no Call of the Day, rather than a weak one.",
                CALL_MIN_PROB * 100,
            )
        else:
            try:
                db.table("daily_slips").upsert(
                    [{"slip_date": today, **call}],
                    on_conflict="slip_date,target_odds,variant",
                    ignore_duplicates=True,
                    returning="minimal",
                ).execute()
                rows.append({"slip_date": today, **call})
                logger.info(
                    "Call of the Day: %.2fx, model %.0f%%.",
                    call["combined_odds"],
                    call["model_prob"] * 100,
                )
            except Exception as exc:  # noqa: BLE001 — other tiers must survive this failing
                logger.error("Call of the Day write failed (migration 0037 applied?): %s", exc)

    logger.info("Built %d slip(s) for %s: %s", len(rows), today, [r["target_odds"] for r in rows])


def _settle(db: Client) -> None:
    cols = "id, slip_date, target_odds, status, legs"
    pending = db.table("daily_slips").select(cols).eq("status", "pending").limit(100).execute().data
    # A slip dies on its first lost leg, so its remaining legs were left frozen at "pending"
    # even once those matches finished — this pass used to read pending slips only, so a lost
    # slip was never looked at again. Pick those up too and resolve the legs behind the
    # verdict. The verdict itself is never rewritten (see resettle_patch).
    stale = (
        db.table("daily_slips")
        .select(cols)
        .neq("status", "pending")
        # jsonb containment, passed raw: postgrest-py's .contains() stringifies a list of
        # dicts as a Postgres array and blows up on the dict.
        .filter("legs", "cs", '[{"result":"pending"}]')
        .limit(100)
        .execute()
        .data
    )
    if stale:
        logger.info("%d settled slip(s) still carrying unresolved legs.", len(stale))
    pending = pending + stale
    if not pending:
        logger.info("No pending slips.")
        return
    match_ids = sorted({leg["match_id"] for s in pending for leg in s["legs"]})
    rows = (
        db.table("matches")
        .select("id, status, utc_date, home_goals, away_goals")
        .in_("id", match_ids)
        .execute()
        .data
    )
    matches = {m["id"]: m for m in rows}
    results = {
        m["id"]: (m["home_goals"], m["away_goals"])
        for m in rows
        if m["status"] == "FINISHED" and m["home_goals"] is not None and m["away_goals"] is not None
    }
    now = datetime.now(UTC)
    for s in pending:
        # A leg whose match was not played is void and the slip settles on the rest.
        patch = resettle_patch(s, results, void_ids(s["legs"], matches, now))
        if patch is None:
            continue
        if "status" in patch:
            patch["settled_at"] = datetime.now(UTC).isoformat()
            logger.info(
                "Slip %s (%sx, %s) settled: %s — %d/%d legs won, %d void.",
                s["id"],
                s["target_odds"],
                s["slip_date"],
                patch["status"].upper(),
                patch["legs_won"],
                len(patch["legs"]),
                sum(leg["result"] == "void" for leg in patch["legs"]),
            )
        else:
            logger.info(
                "Slip %s (%sx, %s) stayed %s; backfilled its unresolved legs — %d/%d won.",
                s["id"],
                s["target_odds"],
                s["slip_date"],
                s["status"].upper(),
                patch["legs_won"],
                len(patch["legs"]),
            )
        db.table("daily_slips").update(patch).eq("id", s["id"]).execute()


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    mode = sys.argv[1] if len(sys.argv) > 1 else "build"
    db = make_client(Settings.from_env())
    if mode == "settle":
        _settle(db)
    else:
        _build(db)


if __name__ == "__main__":
    main()
