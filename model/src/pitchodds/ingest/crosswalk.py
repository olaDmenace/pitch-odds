"""FBref <-> football-data.org team crosswalk.

``propose_crosswalk`` fuzzy-matches FBref squad names to our ``teams`` rows for one competition
(a human verifies the output once). ``load_crosswalk`` reads the verified, checked-in CSV. The CSV
is the source of truth -- unknown FBref names are reported by the ingest job, never guessed.
"""

from __future__ import annotations

import csv
import unicodedata
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import Path

_SUFFIXES = (" fc", " cf", " sc", " afc", " club")


def normalise(name: str) -> str:
    """Lowercase, strip accents, collapse whitespace, drop a trailing club suffix."""
    decomposed = unicodedata.normalize("NFKD", name)
    ascii_name = "".join(c for c in decomposed if not unicodedata.combining(c))
    out = " ".join(ascii_name.lower().split())
    for suf in sorted(_SUFFIXES, key=len, reverse=True):
        if out.endswith(suf):
            out = out[: -len(suf)].strip()
            break
    return out


@dataclass(frozen=True)
class Proposal:
    competition_id: int
    fbref_name: str
    football_data_id: int
    our_name: str
    score: float


def propose_crosswalk(
    fbref_names: Sequence[str], teams: Mapping[int, str], *, competition_id: int
) -> list[Proposal]:
    """For each FBref name, pick the best-matching team by normalised-name similarity."""
    norm_teams = [(tid, name, normalise(name)) for tid, name in teams.items()]
    proposals: list[Proposal] = []
    for fb in fbref_names:
        nfb = normalise(fb)
        best_tid, best_name, best_score = -1, "", 0.0
        for tid, name, nname in norm_teams:
            score = SequenceMatcher(None, nfb, nname).ratio()
            if score > best_score:
                best_tid, best_name, best_score = tid, name, score
        proposals.append(Proposal(competition_id, fb, best_tid, best_name, round(best_score, 3)))
    return proposals


def load_crosswalk(path: str | Path) -> dict[tuple[int, str], int]:
    """Load the verified CSV into {(competition_id, source_name): football_data_id}."""
    xref: dict[tuple[int, str], int] = {}
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            xref[(int(row["competition_id"]), row["source_name"])] = int(row["football_data_id"])
    return xref
