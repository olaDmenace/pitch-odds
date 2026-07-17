"""Live-tick helpers: closing finished matches from a /v4/matches payload.

The live tick watches matches through their window and is therefore the first job to see a
match reach FINISHED. GitHub's best-effort cron can delay the hourly ingest by an hour or
more, so the tick writes the final status/score/winner itself — the same field mapping as
``ingest.mappers.match_to_row``, restricted to the columns that change at full time so the
partial upsert leaves the rest of the row untouched.
"""

from __future__ import annotations

from typing import Any


def finished_match_rows(matches: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Partial `matches` upsert rows for every FINISHED match in a v4 payload."""
    rows = []
    for m in matches:
        if m.get("status") != "FINISHED":
            continue
        score = m.get("score") or {}
        full_time = score.get("fullTime") or {}
        rows.append(
            {
                "id": m["id"],
                "status": "FINISHED",
                "home_goals": full_time.get("home"),
                "away_goals": full_time.get("away"),
                "winner": score.get("winner"),
            }
        )
    return rows
