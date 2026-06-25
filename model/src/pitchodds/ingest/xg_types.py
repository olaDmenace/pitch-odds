"""Source-neutral xG row: one played match with both teams' expected goals.

Produced by every xG source adapter (FBref, Understat) and consumed by xg_join, so the join and
crosswalk are independent of which provider supplied the numbers.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class XgRow:
    date: str  # yyyy-mm-dd
    home_team: str
    away_team: str
    xg_home: float
    xg_away: float
