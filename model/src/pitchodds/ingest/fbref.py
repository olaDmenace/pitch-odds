"""Throttled FBref client + pure match-log parser (xG per match).

FBref publishes per-competition-season "Scores & Fixtures" pages whose table cells carry
``data-stat`` attributes (date, home_team, home_xg, away_xg, away_team). We parse those with the
stdlib HTML parser (no extra deps) and only keep rows that have BOTH xG values (played matches).
The HTTP client reuses the throttle / 429-backoff discipline of the football-data client and caches
fetched pages on disk so re-runs during development don't re-hit FBref.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path

import httpx

FBREF_BASE = "https://fbref.com"


@dataclass(frozen=True)
class MatchLogRow:
    date: str  # ISO yyyy-mm-dd as printed by FBref
    home_team: str
    away_team: str
    xg_home: float
    xg_away: float


class _MatchLogParser(HTMLParser):
    """Collect <td data-stat=...> text per <tr>, emitting one dict of cells per row."""

    _WANT = {"date", "home_team", "home_xg", "away_xg", "away_team"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[dict[str, str]] = []
        self._cur: dict[str, str] | None = None
        self._stat: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = dict(attrs)
        if tag == "tr":
            self._cur = {}
        elif tag in ("td", "th") and self._cur is not None:
            stat = a.get("data-stat")
            self._stat = stat if stat in self._WANT else None
            if self._stat:
                self._cur.setdefault(self._stat, "")

    def handle_data(self, data: str) -> None:
        if self._stat and self._cur is not None:
            self._cur[self._stat] += data.strip()

    def handle_endtag(self, tag: str) -> None:
        if tag in ("td", "th"):
            self._stat = None
        elif tag == "tr" and self._cur is not None:
            self.rows.append(self._cur)
            self._cur = None


def parse_match_log(html: str) -> list[MatchLogRow]:
    """Parse an FBref Scores & Fixtures page into played-match rows (both xG present)."""
    parser = _MatchLogParser()
    parser.feed(html)
    out: list[MatchLogRow] = []
    for c in parser.rows:
        xh, xa = c.get("home_xg", ""), c.get("away_xg", "")
        if not xh or not xa:
            continue  # unplayed / non-data row
        try:
            out.append(
                MatchLogRow(
                    date=c["date"],
                    home_team=c["home_team"],
                    away_team=c["away_team"],
                    xg_home=float(xh),
                    xg_away=float(xa),
                )
            )
        except (KeyError, ValueError):
            continue
    return out


class FbrefClient:
    """Throttled GET with 429 backoff + on-disk page cache. Clock/sleep injectable for tests."""

    def __init__(
        self,
        *,
        min_interval: float = 6.0,
        max_retries: int = 5,
        cache_dir: Path | None = None,
        transport: httpx.BaseTransport | None = None,
        monotonic: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._min_interval = min_interval
        self._max_retries = max_retries
        self._cache_dir = cache_dir
        self._monotonic = monotonic
        self._sleep = sleep
        self._last_request_at: float | None = None
        self._http = httpx.Client(
            base_url=FBREF_BASE,
            headers={"User-Agent": "pitchodds/1.0 (+research; contact via repo)"},
            timeout=30.0,
            transport=transport,
            follow_redirects=True,
        )

    def __enter__(self) -> FbrefClient:
        return self

    def __exit__(self, *exc: object) -> None:
        self._http.close()

    def _throttle(self) -> None:
        if self._last_request_at is not None:
            wait = self._min_interval - (self._monotonic() - self._last_request_at)
            if wait > 0:
                self._sleep(wait)
        self._last_request_at = self._monotonic()

    def get_html(self, path: str) -> str:
        """GET ``path`` and return HTML text; served from cache if present."""
        cache_file = None
        if self._cache_dir is not None:
            cache_file = self._cache_dir / (path.strip("/").replace("/", "_") + ".html")
            if cache_file.exists():
                return cache_file.read_text(encoding="utf-8")

        for attempt in range(self._max_retries + 1):
            self._throttle()
            resp = self._http.get(path)
            if resp.status_code == 429:
                if attempt == self._max_retries:
                    raise RuntimeError(f"FBref rate limited after {attempt + 1} attempts: {path}")
                retry_after = resp.headers.get("Retry-After")
                self._sleep(
                    float(retry_after) if retry_after and retry_after.isdigit() else 2**attempt
                )
                continue
            if resp.status_code >= 400:
                raise RuntimeError(f"GET {path} failed: {resp.status_code}")
            if cache_file is not None:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_text(resp.text, encoding="utf-8")
            return resp.text
        raise RuntimeError(f"Exhausted retries for {path}")  # pragma: no cover

    def match_log(self, path: str) -> list[MatchLogRow]:
        return parse_match_log(self.get_html(path))
