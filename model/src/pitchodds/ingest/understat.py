"""Throttled Understat client + pure datesData parser (xG per match).

Understat embeds each league-season's matches in a script as ``var datesData = JSON.parse('...')``.
The string is a JS string literal that escapes quotes and non-ASCII bytes as ``\\xHH``; we decode
those (unicode_escape then re-interpret as UTF-8) before json.loads. Each played match
(``isResult``) yields one source-neutral XgRow. Plain HTTP, so this runs unattended in CI -- the
whole reason we use Understat over FBref. The client throttles politely and caches pages on disk.
"""

from __future__ import annotations

import json
import re
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx

from .xg_types import XgRow

UNDERSTAT_BASE = "https://understat.com"
_DATES = re.compile(r"datesData\s*=\s*JSON\.parse\('(.+?)'\)\s*;", re.DOTALL)


def _decode(raw: str) -> str:
    """Decode Understat's \\xHH-escaped JS string literal into real UTF-8 text."""
    return raw.encode("utf-8").decode("unicode_escape").encode("latin-1").decode("utf-8")


def parse_dates_data(html: str) -> list[XgRow]:
    """Parse an Understat league page into played-match XgRows."""
    m = _DATES.search(html)
    if not m:
        return []
    data: Any = json.loads(_decode(m.group(1)))
    matches = data if isinstance(data, list) else [x for v in data.values() for x in v]
    out: list[XgRow] = []
    for mt in matches:
        if not mt.get("isResult"):
            continue
        try:
            out.append(
                XgRow(
                    date=mt["datetime"][:10],
                    home_team=mt["h"]["title"],
                    away_team=mt["a"]["title"],
                    xg_home=float(mt["xG"]["h"]),
                    xg_away=float(mt["xG"]["a"]),
                )
            )
        except (KeyError, TypeError, ValueError):
            continue
    return out


class UnderstatClient:
    """Throttled GET with on-disk cache. Clock/sleep injectable for tests."""

    def __init__(
        self,
        *,
        min_interval: float = 3.0,
        max_retries: int = 4,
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
            base_url=UNDERSTAT_BASE,
            headers={"User-Agent": "pitchodds/1.0 (+research; contact via repo)"},
            timeout=30.0,
            transport=transport,
            follow_redirects=True,
        )

    def __enter__(self) -> UnderstatClient:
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
                    raise RuntimeError(f"Understat rate limited: {path}")
                self._sleep(2**attempt)
                continue
            if resp.status_code >= 400:
                raise RuntimeError(f"GET {path} failed: {resp.status_code}")
            if cache_file is not None:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_text(resp.text, encoding="utf-8")
            return resp.text
        raise RuntimeError(f"Exhausted retries for {path}")  # pragma: no cover

    def league_season(self, league: str, year: int) -> list[XgRow]:
        return parse_dates_data(self.get_html(f"/league/{league}/{year}"))
