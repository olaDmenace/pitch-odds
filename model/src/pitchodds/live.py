"""Live-tick helpers: closing finished matches from a /v4/matches payload.

The live tick watches matches through their window and is therefore the first job to see a
match reach FINISHED. GitHub's best-effort cron can delay the hourly ingest by an hour or
more, so the tick writes the final status/score/winner itself — the same field mapping as
``ingest.mappers.match_to_row``, restricted to the columns that change at full time so the
partial upsert leaves the rest of the row untouched.
"""

from __future__ import annotations

from typing import Any

from .ingest.mappers import ninety_minute_score


def final_state_rows(finished_matches: list[dict[str, Any]], now_iso: str) -> list[dict[str, Any]]:
    """live_state closure rows for matches the `matches` table says are FINISHED.

    The sweep behind this exists because a skipped tick otherwise leaves a match frozen
    "in play" in the live view forever (observed 2026-07-17: two matches finished 2-1 and
    1-0 still showing IN_PLAY from a 23:43 tick)."""
    return [
        {
            "match_id": m["id"],
            "status": "FINISHED",
            "minute_est": None,
            "home_goals": m.get("home_goals") or 0,
            "away_goals": m.get("away_goals") or 0,
            "updated_at": now_iso,
        }
        for m in finished_matches
    ]


def finished_match_rows(matches: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Partial `matches` upsert rows for every FINISHED match in a v4 payload."""
    rows = []
    for m in matches:
        if m.get("status") != "FINISHED":
            continue
        score = m.get("score") or {}
        home_goals, away_goals = ninety_minute_score(score)
        rows.append(
            {
                "id": m["id"],
                "status": "FINISHED",
                "home_goals": home_goals,
                "away_goals": away_goals,
                "winner": score.get("winner"),
            }
        )
    return rows
