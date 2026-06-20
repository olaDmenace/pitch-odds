"""Pure helpers to derive last-5 form and head-to-head lines from finished matches.

Kept free of I/O so they are unit-testable. The reasoning script fetches the matches from
Supabase and feeds them here; these functions only shape the strings the prompt will show.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any


def outcome_char(team_id: int, home_team_id: int, home_goals: int, away_goals: int) -> str:
    """Result from ``team_id``'s perspective: 'W', 'D', or 'L'."""
    if home_goals == away_goals:
        return "D"
    home_won = home_goals > away_goals
    team_is_home = team_id == home_team_id
    return "W" if home_won == team_is_home else "L"


def form_from_matches(
    matches: Sequence[Mapping[str, Any]], team_id: int, *, limit: int = 5
) -> list[str]:
    """W/D/L for ``team_id`` over ``matches`` (already finished, most-recent-first)."""
    form: list[str] = []
    for m in matches:
        form.append(outcome_char(team_id, m["home_team_id"], m["home_goals"], m["away_goals"]))
        if len(form) >= limit:
            break
    return form


def h2h_lines(
    matches: Sequence[Mapping[str, Any]],
    names: Mapping[int, str],
    *,
    limit: int = 5,
) -> list[str]:
    """Render head-to-head meetings as 'Home 2-1 Away' lines (most-recent-first)."""
    lines: list[str] = []
    for m in matches[:limit]:
        home = names.get(m["home_team_id"], str(m["home_team_id"]))
        away = names.get(m["away_team_id"], str(m["away_team_id"]))
        lines.append(f"{home} {m['home_goals']}-{m['away_goals']} {away}")
    return lines
