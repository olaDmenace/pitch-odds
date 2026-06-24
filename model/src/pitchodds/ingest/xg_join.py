"""Pure join of FBref match-log rows to our matches.

Map FBref squad names -> our team ids via the crosswalk, then match each FBref row to one of our
matches by (home_team_id, away_team_id) and a date within +/-1 day (FBref/our kickoff dates can
differ by a day across timezones). Rows that can't be mapped or matched are returned separately so
the caller can log them -- they are never silently dropped (correctness rule).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date

from .fbref import MatchLogRow


@dataclass(frozen=True)
class OurMatch:
    id: int
    competition_id: int
    home_team_id: int
    away_team_id: int
    date: str  # yyyy-mm-dd (the matches.utc_date calendar day)


def _d(s: str) -> date:
    return date.fromisoformat(s[:10])


def join_xg(
    fbref_rows: Sequence[MatchLogRow],
    our_matches: Sequence[OurMatch],
    xref: Mapping[tuple[int, str], int],
    *,
    competition_id: int,
) -> tuple[list[dict], list[dict]]:
    """Return (matched_rows_for_upsert, unmatched_rows_for_logging)."""
    by_pair: dict[tuple[int, int], list[OurMatch]] = {}
    for m in our_matches:
        by_pair.setdefault((m.home_team_id, m.away_team_id), []).append(m)

    matched: list[dict] = []
    unmatched: list[dict] = []
    for r in fbref_rows:
        hid = xref.get((competition_id, r.home_team))
        aid = xref.get((competition_id, r.away_team))
        if hid is None or aid is None:
            unmatched.append({"reason": "unmapped_team", "row": r})
            continue
        candidates = by_pair.get((hid, aid), [])
        hit = next((m for m in candidates if abs((_d(m.date) - _d(r.date)).days) <= 1), None)
        if hit is None:
            unmatched.append({"reason": "no_date_match", "row": r})
            continue
        matched.append({"match_id": hit.id, "xg_home": r.xg_home, "xg_away": r.xg_away})
    return matched, unmatched
