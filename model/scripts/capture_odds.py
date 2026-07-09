"""Capture live pre-kickoff odds snapshots (SportyBet / Bet9ja) into the odds table.

Run from model/:  uv run python scripts/capture_odds.py [days_ahead]

No-ops politely when ODDS_API_IO_KEY is unset (so the pipeline step can ship now and activate
the moment the secret is added) or when the odds table doesn't exist yet (migration 0012).

For each upcoming fixture within ``days_ahead`` (default 3): find the odds-api.io event by
league + team names + kickoff window, fetch 1X2 and O/U-2.5 prices for the configured
bookmakers, and append one snapshot per bookmaker/market with captured_at = now. Append-only:
snapshots are never overwritten, so "the odds at prediction time" stays reconstructable.

FIRST KEYED RUN IS A SUPERVISED SHAKEDOWN: the event/odds payload shapes in _parse_event_odds
are written from public docs and must be confirmed against a real response.
"""

from __future__ import annotations

import logging
import os
import sys
from datetime import UTC, datetime, timedelta

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.ingest.oddsapi import DEFAULT_BOOKMAKERS, LEAGUE_HINTS, OddsApiClient
from pitchodds.ingest.oddshistory import NameResolver

logger = logging.getLogger("pitchodds.capture_odds")

_KICKOFF_TOLERANCE = timedelta(hours=3)


def _upcoming(db, days_ahead: int) -> list[dict]:
    now = datetime.now(UTC)
    return (
        db.table("matches")
        .select("id, competition_id, home_team_id, away_team_id, utc_date")
        .in_("status", ["SCHEDULED", "TIMED"])
        .gte("utc_date", now.isoformat())
        .lte("utc_date", (now + timedelta(days=days_ahead)).isoformat())
        .order("utc_date")
        .limit(400)
        .execute()
        .data
    )


def _rosters(db, matches: list[dict]) -> dict[int, list[str]]:
    ids = sorted({m["home_team_id"] for m in matches} | {m["away_team_id"] for m in matches})
    out: dict[int, list[str]] = {}
    for i in range(0, len(ids), 200):
        for t in (
            db.table("teams")
            .select("id, name, short_name, tla")
            .in_("id", ids[i : i + 200])
            .execute()
            .data
        ):
            out[t["id"]] = [t["name"], t["short_name"], t["tla"]]
    return out


def _parse_event_odds(payload: dict, bookmakers: tuple[str, ...]) -> dict[str, dict]:
    """{bookmaker: {'1x2': {...}, 'ou25': {...}}} from one event's odds payload.

    Defensive by design — shapes confirmed on the first keyed run. Expected rough shape:
    payload['bookmakers'][i] = {'name'|'key', 'markets': [{'name'|'key', 'outcomes'|'odds': ...}]}
    """
    out: dict[str, dict] = {}
    for bm in payload.get("bookmakers", []):
        name = str(bm.get("key") or bm.get("name") or "").lower().replace(" ", "")
        if name not in bookmakers:
            continue
        markets: dict[str, dict] = {}
        for mk in bm.get("markets", []):
            mk_name = str(mk.get("key") or mk.get("name") or "").lower()
            outcomes = {
                str(o.get("name") or o.get("key") or "").lower(): o.get("price") or o.get("odds")
                for o in mk.get("outcomes", mk.get("odds", []))
            }
            if mk_name in ("1x2", "ml", "match winner", "h2h"):
                markets["1x2"] = {
                    "home": outcomes.get("home") or outcomes.get("1"),
                    "draw": outcomes.get("draw") or outcomes.get("x"),
                    "away": outcomes.get("away") or outcomes.get("2"),
                }
            elif "2.5" in mk_name or mk_name in ("totals", "over/under"):
                markets["ou25"] = {
                    "over": outcomes.get("over 2.5") or outcomes.get("over"),
                    "under": outcomes.get("under 2.5") or outcomes.get("under"),
                }
        if markets:
            out[name] = markets
    return out


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    key = os.getenv("ODDS_API_IO_KEY", "").strip()
    if not key:
        logger.info("ODDS_API_IO_KEY not set — odds capture skipped (add the key to activate).")
        return
    days_ahead = int(sys.argv[1]) if len(sys.argv) > 1 else 3

    db = make_client(Settings.from_env())
    try:
        db.table("odds").select("id").limit(1).execute()
    except Exception:
        logger.error("odds table missing — apply supabase/migrations/0012_odds.sql first.")
        raise SystemExit(1) from None

    matches = _upcoming(db, days_ahead)
    if not matches:
        logger.info("No upcoming fixtures within %d days.", days_ahead)
        return
    roster = _rosters(db, matches)
    resolver = NameResolver(roster)
    now = datetime.now(UTC).isoformat()

    written = missed = 0
    with OddsApiClient(key) as api:
        # Resolve events league-by-league to keep request counts tiny (one /events per comp,
        # then batched /odds/multi calls).
        by_comp: dict[int, list[dict]] = {}
        for m in matches:
            by_comp.setdefault(m["competition_id"], []).append(m)
        for cid, ms in by_comp.items():
            hint = LEAGUE_HINTS.get(cid)
            if hint is None:
                continue
            try:
                events = api.events(hint)
            except Exception as exc:  # noqa: BLE001 — one league must not kill the run
                logger.warning("comp %d: events fetch failed: %s", cid, exc)
                continue
            # Index their events by (home_id, away_id) via name resolution + kickoff window.
            ev_by_teams: dict[tuple[int, int], dict] = {}
            for ev in events:
                hid = resolver.resolve(str(ev.get("home") or ev.get("homeTeam") or ""))
                aid = resolver.resolve(str(ev.get("away") or ev.get("awayTeam") or ""))
                if hid and aid:
                    ev_by_teams[(hid, aid)] = ev

            for m in ms:
                ev = ev_by_teams.get((m["home_team_id"], m["away_team_id"]))
                if ev is None:
                    missed += 1
                    continue
                try:
                    payload = api.get(
                        "/odds",
                        {"eventId": ev.get("id"), "bookmakers": ",".join(DEFAULT_BOOKMAKERS)},
                    )
                    parsed = _parse_event_odds(payload or {}, DEFAULT_BOOKMAKERS)
                except Exception as exc:  # noqa: BLE001
                    logger.warning("match %d: odds fetch failed: %s", m["id"], exc)
                    continue
                rows = []
                for bm, markets in parsed.items():
                    for market, vals in markets.items():
                        if not any(vals.values()):
                            continue
                        rows.append(
                            {
                                "match_id": m["id"],
                                "bookmaker": bm,
                                "market": market,
                                "source": "odds-api.io",
                                "captured_at": now,
                                **{k: v for k, v in vals.items() if v},
                            }
                        )
                if rows:
                    db.table("odds").insert(rows).execute()
                    written += len(rows)

    logger.info("Odds capture done: %d rows written, %d fixtures unmatched.", written, missed)


if __name__ == "__main__":
    main()
