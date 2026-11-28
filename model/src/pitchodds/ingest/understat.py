"""Throttled Understat client + JSON parser (xG per match).

Understat serves each league-season's matches from a JSON endpoint,
``GET /getLeagueData/{league}/{year}``, which returns ``{teams, players, dates}``. The endpoint
only answers requests carrying the ``X-Requested-With: XMLHttpRequest`` header its own front-end
sends (otherwise it 404s), so the client always sends it. Each played match (``isResult``) in
``dates`` yields one source-neutral XgRow. Plain HTTP -> runs unattended in CI, the whole reason
we use Understat over FBref. The client throttles politely and caches responses on disk.
"""

from __future__ import annotations

import json
import time
from collections.abc import Callable, Iterable
from pathlib import Path
from typing import Any

import httpx

from .xg_types import XgRow

UNDERSTAT_BASE = "https://understat.com"


def parse_matches(matches: Iterable[dict[str, Any]]) -> list[XgRow]:
    """Turn Understat ``dates`` match dicts into played-match XgRows."""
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


def parse_league_data(text: str) -> list[XgRow]:
    """Parse a ``getLeagueData`` JSON payload into played-match XgRows."""
    data: Any = json.loads(text)
    dates = data["dates"] if isinstance(data, dict) else data
    return parse_matches(dates)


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
            headers={
                "User-Agent": "pitchodds/1.0 (+research; contact via repo)",
                "X-Requested-With": "XMLHttpRequest",
            },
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

    def get_text(self, path: str) -> str:
        cache_file = None
        if self._cache_dir is not None:
            cache_file = self._cache_dir / (path.strip("/").replace("/", "_") + ".json")
            if cache_file.exists():
                return cache_file.read_text(encoding="utf-8")
        for attempt in range(self._max_retries + 1):
            self._throttle()
            # Same resilience contract as the football-data client: transient transport errors
            # (connection reset, DNS blips) and 429/5xx retry with exponential backoff; other 4xx
            # raise immediately. A CI network wobble must not kill the whole xG refresh.
            try:
                resp = self._http.get(path)
            except httpx.TransportError as exc:
                if attempt == self._max_retries:
                    raise RuntimeError(
                        f"GET {path} failed after {attempt + 1} attempts: {exc!r}"
                    ) from exc
                self._sleep(float(2**attempt))
                continue
            if resp.status_code == 429 or resp.status_code >= 500:
                if attempt == self._max_retries:
                    raise RuntimeError(f"GET {path} failed: {resp.status_code}")
                self._sleep(float(2**attempt))
                continue
            if resp.status_code >= 400:
                raise RuntimeError(f"GET {path} failed: {resp.status_code}")
            if resp.text.lstrip().startswith("<"):
                # Understat answers 200 with an HTML page when it is down for maintenance
                # ("We will come back soon", seen 2026-11-28). Say so plainly, and never
                # cache it: a cached page would be re-read as data on every later run.
                raise RuntimeError(
                    f"GET {path}: Understat served an HTML page instead of data "
                    "(site down or under maintenance)"
                )
            if cache_file is not None:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_text(resp.text, encoding="utf-8")
            return resp.text
        raise RuntimeError(f"Exhausted retries for {path}")  # pragma: no cover

    def league_season(self, league: str, year: int) -> list[XgRow]:
        return parse_league_data(self.get_text(f"/getLeagueData/{league}/{year}"))
