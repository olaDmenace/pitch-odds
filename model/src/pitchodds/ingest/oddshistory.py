"""Historical bookmaker odds from football-data.co.uk, crosswalked to our match ids.

football-data.co.uk publishes free per-season CSVs for the major European leagues with Bet365
('B365*') and Pinnacle ('PS*'/'P*') pre-match odds for 1X2 and Over/Under 2.5. Their odds are
collected 1-2 days before kickoff — the same cadence our predictions publish at, which makes them
an honest stand-in for "the market price at prediction time" (sharper than closing-odds studies
would flatter us with, and matching what live capture will see).

The CSVs key matches by (date, home team name, away team name) with their own name conventions
('Man United', "Nott'm Forest", 'Ath Madrid'), so this module resolves names against our per-
competition roster: exact normalized match -> hand aliases -> unique fuzzy match. A competition
whose season resolves below MIN_MATCH_RATE fails loudly rather than silently dropping matches.
"""

from __future__ import annotations

import csv
import io
import logging
import re
import time
import unicodedata
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from difflib import SequenceMatcher
from pathlib import Path

import httpx

logger = logging.getLogger("pitchodds.oddshistory")

BASE = "https://www.football-data.co.uk/mmz4281"

# competition_id (football-data.org) -> football-data.co.uk division code.
CSV_DIVISIONS: dict[int, str] = {
    2021: "E0",  # Premier League
    2016: "E1",  # Championship
    2002: "D1",  # Bundesliga
    2014: "SP1",  # La Liga
    2019: "I1",  # Serie A
    2015: "F1",  # Ligue 1
    2003: "N1",  # Eredivisie
    2017: "P1",  # Primeira Liga
}

MIN_MATCH_RATE = 0.90  # below this share of resolved rows, fail the season loudly

# CSV name -> enough of our name to resolve. Only the genuinely ambiguous ones live here; the
# normalizer + fuzzy matcher handles the rest. Keys are normalized forms of the CSV names.
_ALIASES: dict[str, str] = {
    "man united": "manchester united",
    "man city": "manchester city",
    "nottm forest": "nottingham forest",
    "sheffield weds": "sheffield wednesday",
    "qpr": "queens park rangers",
    "spurs": "tottenham",
    "wolves": "wolverhampton",
    "ein frankfurt": "eintracht frankfurt",
    "mgladbach": "monchengladbach",
    "leverkusen": "bayer leverkusen",
    "fc koln": "koln",
    "ath madrid": "atletico madrid",
    "ath bilbao": "athletic",  # Athletic Club
    "espanol": "espanyol",
    "sociedad": "real sociedad",
    "betis": "real betis",
    "vallecano": "rayo vallecano",
    "paris sg": "paris saint germain",  # exact vs our 'Paris Saint-Germain FC'; NOT 'Paris FC'
    "rennes": "stade rennais",  # our 'Stade Rennais FC 1901' shares no substring with 'Rennes'
    "st etienne": "saint etienne",
    "sp lisbon": "sporting",  # Sporting CP
    "estrela": "estrela da amadora",
    "guimaraes": "vitoria guimaraes",
    "sp braga": "braga",
    "psv eindhoven": "psv",
    "az alkmaar": "az",  # every identifier of AZ is 2 letters — exact-only, needs the pin
    "for sittard": "fortuna sittard",
    "nijmegen": "nec",
    "waalwijk": "rkc waalwijk",
    "groningen": "fc groningen",
    "inter": "internazionale",  # our 'FC Internazionale Milano'
}


def season_code(start_year: int) -> str:
    """football-data.org season start year -> football-data.co.uk code (2024 -> '2425')."""
    return f"{start_year % 100:02d}{(start_year + 1) % 100:02d}"


def normalize(name: str) -> str:
    """Lowercase, strip accents/punctuation and org noise ('FC', 'CF', '1.') for matching.

    Hyphens become SPACES (not deleted): 'Saint-Étienne' must normalize to 'saint etienne',
    not the unmatchable 'saintetienne' — a one-word fusion once misrouted every Paris SG row
    to the newly-promoted Paris FC via the containment rule."""
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    s = re.sub(r"[-–—]", " ", s.lower()).replace("'", "")
    s = re.sub(r"[^a-z0-9 ]", "", s)
    words = [w for w in s.split() if w not in {"fc", "cf", "afc", "ac", "cd", "sc", "1", "de"}]
    return " ".join(words)


@dataclass(frozen=True)
class OddsRow:
    """One match's pre-match odds from one bookmaker."""

    match_id: int
    bookmaker: str  # 'B365' | 'PS'
    kickoff: datetime
    h: float | None = None
    d: float | None = None
    a: float | None = None
    over: float | None = None
    under: float | None = None


class NameResolver:
    """Resolve a CSV team name to a team id within one competition's roster."""

    def __init__(self, roster: dict[int, list[str]]) -> None:
        # roster: team_id -> candidate names (name, short_name, tla)
        self._exact: dict[str, int] = {}
        self._norms: list[tuple[str, int]] = []
        for tid, names in roster.items():
            for n in names:
                if not n:
                    continue
                norm = normalize(n)
                if norm:
                    self._exact.setdefault(norm, tid)
                    # Containment/fuzzy corpus excludes short codes: a 3-letter TLA like 'EST'
                    # (Estoril) is a substring of half the league ('ESTrela'...), poisoning the
                    # containment rule with false ambiguity. TLAs still match exactly above.
                    if len(norm) >= 4:
                        self._norms.append((norm, tid))
        self._cache: dict[str, int | None] = {}

    def resolve(self, csv_name: str) -> int | None:
        if csv_name in self._cache:
            return self._cache[csv_name]
        norm = normalize(csv_name)
        norm = _ALIASES.get(norm, norm)
        tid = self._exact.get(norm)
        if tid is None:
            # containment: 'dortmund' in 'borussia dortmund'
            hits = {t for n, t in self._norms if norm and (norm in n or n in norm)}
            if len(hits) == 1:
                tid = hits.pop()
        if tid is None:
            # last resort: unique best fuzzy match above a conservative bar
            scored = sorted(
                ((SequenceMatcher(None, norm, n).ratio(), t) for n, t in self._norms),
                reverse=True,
            )
            if scored and scored[0][0] >= 0.75:
                best, best_tid = scored[0]
                runner = next((s for s, t in scored if t != best_tid), 0.0)
                if best - runner >= 0.05:
                    tid = best_tid
        if tid is None:
            logger.warning("unresolved team name: %r (normalized %r)", csv_name, norm)
        self._cache[csv_name] = tid
        return tid


def _fnum(row: dict, key: str) -> float | None:
    v = (row.get(key) or "").strip()
    try:
        return float(v) if v else None
    except ValueError:
        return None


def _parse_date(row: dict) -> datetime | None:
    raw = (row.get("Date") or "").strip()
    if not raw:
        return None
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try:
            return datetime.strptime(raw, fmt).replace(tzinfo=UTC)
        except ValueError:
            continue
    return None


def fetch_season_csv(
    division: str,
    code: str,
    cache_dir: Path | None = None,
    client: httpx.Client | None = None,
    max_retries: int = 3,
) -> str | None:
    """Fetch (and cache) one season CSV; None when the season isn't published.

    Same resilience contract as the other ingest clients: transient transport errors and 5xx
    retry with exponential backoff; a 404 (season not published) returns None immediately."""
    cache_file = (cache_dir / f"{division}_{code}.csv") if cache_dir else None
    if cache_file is not None and cache_file.exists():
        return cache_file.read_text(encoding="utf-8", errors="replace")
    own = client is None
    client = client or httpx.Client(timeout=30.0, follow_redirects=True)
    try:
        for attempt in range(max_retries + 1):
            try:
                resp = client.get(f"{BASE}/{code}/{division}.csv")
            except httpx.TransportError as exc:
                if attempt == max_retries:
                    raise
                logger.warning("CSV %s/%s fetch retry after %r", code, division, exc)
                time.sleep(float(2**attempt))
                continue
            if resp.status_code >= 500:
                if attempt == max_retries:
                    return None
                time.sleep(float(2**attempt))
                continue
            if resp.status_code != 200 or not resp.text.strip():
                return None
            if cache_file is not None:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_text(resp.text, encoding="utf-8")
            return resp.text
        return None  # pragma: no cover
    finally:
        if own:
            client.close()


def _joined(
    text: str, matches: list[dict], roster: dict[int, list[str]]
) -> tuple[list[tuple[dict, dict]], int]:
    """Join CSV rows to our matches: [(csv_row, match)], and how many CSV rows there were.

    A CSV row joins when both names resolve and a match with those teams exists within
    +/-1 day of the CSV date."""
    resolver = NameResolver(roster)
    by_key: dict[tuple[int, int, str], dict] = {}
    for m in matches:
        day = m["utc_date"][:10]
        for delta in (-1, 0, 1):
            d = (datetime.fromisoformat(day) + timedelta(days=delta)).date().isoformat()
            by_key.setdefault((m["home_team_id"], m["away_team_id"], d), m)

    out: list[tuple[dict, dict]] = []
    total = 0
    for row in csv.DictReader(io.StringIO(text.lstrip("﻿"))):
        if not (row.get("HomeTeam") or "").strip():
            continue
        total += 1
        date = _parse_date(row)
        hid = resolver.resolve(row["HomeTeam"])
        aid = resolver.resolve(row["AwayTeam"])
        if date is None or hid is None or aid is None:
            continue
        m = by_key.get((hid, aid, date.date().isoformat()))
        if m is not None:
            out.append((row, m))
    return out, total


@dataclass(frozen=True)
class XgRow:
    """One match's expected goals as published in the season CSV (2026-27 onwards)."""

    match_id: int
    xg_home: float
    xg_away: float


def crosswalk_xg(
    text: str, matches: list[dict], roster: dict[int, list[str]]
) -> tuple[list[XgRow], int, int]:
    """Join one season CSV's HxG/AxG columns to our matches.

    Returns (xg_rows, resolved_rows, csv_rows). Seasons before 2026-27 have no xG columns and
    return no rows; a joined row with a blank or unparseable xG is skipped, never guessed."""
    joined, total = _joined(text, matches, roster)
    out: list[XgRow] = []
    for row, m in joined:
        xh, xa = _fnum(row, "HxG"), _fnum(row, "AxG")
        if xh is None or xa is None or xh < 0 or xa < 0:
            continue
        out.append(XgRow(m["id"], xh, xa))
    return out, len(joined), total


def crosswalk_season(
    text: str,
    matches: list[dict],
    roster: dict[int, list[str]],
) -> tuple[list[OddsRow], int, int]:
    """Join one season CSV to our matches. Returns (odds_rows, resolved_rows, csv_rows).

    ``matches``: our FINISHED matches for the comp+season (id, home_team_id, away_team_id,
    utc_date ISO). A CSV row joins when both names resolve and a match with those teams exists
    within +/-1 day of the CSV date.
    """
    joined, total = _joined(text, matches, roster)
    out: list[OddsRow] = []
    for row, m in joined:
        kickoff = datetime.fromisoformat(m["utc_date"].replace("Z", "+00:00"))
        b365 = OddsRow(
            m["id"],
            "B365",
            kickoff,
            h=_fnum(row, "B365H"),
            d=_fnum(row, "B365D"),
            a=_fnum(row, "B365A"),
            over=_fnum(row, "B365>2.5"),
            under=_fnum(row, "B365<2.5"),
        )
        ps = OddsRow(
            m["id"],
            "PS",
            kickoff,
            h=_fnum(row, "PSH"),
            d=_fnum(row, "PSD"),
            a=_fnum(row, "PSA"),
            over=_fnum(row, "P>2.5"),
            under=_fnum(row, "P<2.5"),
        )
        for r in (b365, ps):
            if r.h or r.over:  # keep a bookmaker's row only if it priced something
                out.append(r)
    return out, len(joined), total
