"""Capture live pre-kickoff odds snapshots (SportyBet / Bet9ja) into the odds table.

Run from model/:  uv run python scripts/capture_odds.py [days_ahead]

No-ops politely when ODDS_API_IO_KEY is unset (so the pipeline step ships dark and activates the
moment the secret is added). Payload shapes verified against the live API 2026-07-13.

For each of our upcoming fixtures within ``days_ahead`` (default 3): find the odds-api.io event
in the same league by team-name resolution + kickoff within 3 hours, fetch SportyBet/Bet9ja
prices, and append one snapshot per bookmaker/market ('1x2' from their 'ML', 'ou25' from the
2.5 line of their 'Totals') with captured_at = now. Append-only: snapshots are never
overwritten, so "the odds at prediction time" stays reconstructable forever.
"""

from __future__ import annotations

import logging
import os
import sys
from datetime import UTC, datetime, timedelta

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.ingest.oddsapi import DEFAULT_BOOKMAKERS, LEAGUE_SLUGS, OddsApiClient
from pitchodds.ingest.oddshistory import NameResolver

logger = logging.getLogger("pitchodds.capture_odds")

_KICKOFF_TOLERANCE = timedelta(hours=3)


def _fnum(v) -> float | None:
    try:
        return float(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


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


def parse_event_odds(payload: dict, bookmakers: tuple[str, ...]) -> dict[str, dict]:
    """{normalized_bookmaker: {'1x2': {...}, 'ou25': {...}}} from a verified /odds payload.

    payload['bookmakers'] is a dict keyed by DISPLAY name; each value is a list of markets:
    'ML' (1X2, one odds row), 'Totals' (rows per handicap line — we take hdp == 2.5), and
    others we ignore. Odds arrive as strings.
    """
    wanted = {b.lower().replace(" ", ""): b for b in bookmakers}
    out: dict[str, dict] = {}
    for display, markets in (payload.get("bookmakers") or {}).items():
        key = display.lower().replace(" ", "")
        if key not in wanted:
            continue
        parsed: dict[str, dict] = {}
        for mk in markets or []:
            name = (mk.get("name") or "").lower()
            rows = mk.get("odds") or []
            if name == "ml" and rows:
                parsed["1x2"] = {
                    "home": _fnum(rows[0].get("home")),
                    "draw": _fnum(rows[0].get("draw")),
                    "away": _fnum(rows[0].get("away")),
                }
            elif name == "totals":
                for row in rows:
                    if _fnum(row.get("hdp")) == 2.5:
                        parsed["ou25"] = {
                            "over": _fnum(row.get("over")),
                            "under": _fnum(row.get("under")),
                        }
                        break
            elif name == "both teams to score" and rows:
                # Verified live 2026-09-07: one row, {'yes': '1.77', 'no': '2.06'}. Without
                # this branch the slip builder had only two markets to pick legs from while
                # the app was publishing BTTS probabilities it could never price.
                parsed["btts"] = {
                    "yes": _fnum(rows[0].get("yes")),
                    "no": _fnum(rows[0].get("no")),
                }
        if parsed:
            out[key] = parsed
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

    written = matched = missed = 0
    with OddsApiClient(key) as api:
        by_comp: dict[int, list[dict]] = {}
        for m in matches:
            by_comp.setdefault(m["competition_id"], []).append(m)
        for cid, ms in by_comp.items():
            slug = LEAGUE_SLUGS.get(cid)
            if slug is None:
                continue
            try:
                events = api.events(slug)
            except Exception as exc:  # noqa: BLE001 — one league must not kill the run
                logger.warning("comp %d (%s): events fetch failed: %s", cid, slug, exc)
                continue
            # Index their events by (home_id, away_id): resolve their names onto our roster and
            # require the kickoff to agree within tolerance (guards against name collisions).
            ev_by_teams: dict[tuple[int, int], dict] = {}
            for ev in events:
                hid = resolver.resolve(str(ev.get("home") or ""))
                aid = resolver.resolve(str(ev.get("away") or ""))
                if hid and aid:
                    ev_by_teams[(hid, aid)] = ev

            for m in ms:
                ev = ev_by_teams.get((m["home_team_id"], m["away_team_id"]))
                if ev is not None:
                    ours = datetime.fromisoformat(m["utc_date"].replace("Z", "+00:00"))
                    theirs = datetime.fromisoformat(str(ev["date"]).replace("Z", "+00:00"))
                    if abs(ours - theirs) > _KICKOFF_TOLERANCE:
                        ev = None
                if ev is None:
                    missed += 1
                    continue
                matched += 1
                try:
                    parsed = parse_event_odds(api.odds(ev["id"]), DEFAULT_BOOKMAKERS)
                except Exception as exc:  # noqa: BLE001
                    logger.warning("match %d: odds fetch failed: %s", m["id"], exc)
                    continue
                rows = []
                for bm, markets in parsed.items():
                    for market, vals in markets.items():
                        if not any(v for v in vals.values()):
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

    logger.info(
        "Odds capture done: %d rows written across %d matched fixtures; %d unmatched.",
        written,
        matched,
        missed,
    )


if __name__ == "__main__":
    main()
