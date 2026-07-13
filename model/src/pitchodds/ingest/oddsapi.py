"""odds-api.io client: live pre-match odds for the Nigerian-market bookmakers.

Path B of the odds work: capture SportyBet / Bet9ja (free tier allows 2 bookmakers; 1xBet joins
on the paid Starter plan) pre-kickoff snapshots into the append-only ``odds`` table. The free
tier allows 100 requests/hour and dev/testing use — our daily capture of the next few days'
fixtures needs well under that.

Shapes verified against the live API (2026-07-13): sport slug is 'football'; bookmaker names
are case-sensitive display names ('SportyBet', 'Bet9ja'); /odds returns a dict with a
'bookmakers' object keyed by display name, each a list of markets ('ML' 1X2, 'Totals' with a
per-line hdp, 'Both Teams To Score'), with odds as strings.

Same resilience contract as the football-data client: throttle, bounded retries with backoff on
429/5xx/transport errors, hard failure on other 4xx.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from typing import Any

import httpx

logger = logging.getLogger("pitchodds.oddsapi")

BASE_URL = "https://api.odds-api.io/v3"
SPORT = "football"
# API identifiers are the display names; free tier allows 2 bookmakers ('1xbet' joins on Starter).
DEFAULT_BOOKMAKERS = ("SportyBet", "Bet9ja")

# competition id (football-data ids kept as our internal keys) -> odds-api.io league slug.
# Verified against /v3/leagues 2026-07-13, except the two dormant tournaments (no scheduled
# events between editions — re-verify when their fixtures appear).
LEAGUE_SLUGS: dict[int, str] = {
    2021: "england-premier-league",
    2016: "england-championship",
    2002: "germany-bundesliga",
    2014: "spain-laliga",
    2019: "italy-serie-a",
    2015: "france-ligue-1",
    2003: "netherlands-eredivisie",
    2017: "portugal-liga-portugal",
    2013: "brazil-brasileiro-serie-a",
    2001: "international-clubs-uefa-champions-league",
    2000: "international-fifa-world-cup",
    2018: "international-uefa-euro",  # dormant; unverified guess until fixtures exist
}


class OddsApiError(RuntimeError):
    pass


class OddsApiClient:
    def __init__(
        self,
        api_key: str,
        *,
        min_interval: float = 1.5,
        max_retries: int = 4,
        sleep: Callable[[float], None] = time.sleep,
        monotonic: Callable[[], float] = time.monotonic,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._key = api_key
        self._min_interval = min_interval
        self._max_retries = max_retries
        self._sleep = sleep
        self._monotonic = monotonic
        self._last_at: float | None = None
        self._http = httpx.Client(base_url=BASE_URL, timeout=30.0, transport=transport)

    def __enter__(self) -> OddsApiClient:
        return self

    def __exit__(self, *exc: object) -> None:
        self._http.close()

    def _throttle(self) -> None:
        if self._last_at is not None:
            wait = self._min_interval - (self._monotonic() - self._last_at)
            if wait > 0:
                self._sleep(wait)
        self._last_at = self._monotonic()

    def get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        params = {**(params or {}), "apiKey": self._key}
        for attempt in range(self._max_retries + 1):
            self._throttle()
            try:
                resp = self._http.get(path, params=params)
            except httpx.TransportError as exc:
                if attempt == self._max_retries:
                    raise OddsApiError(f"GET {path} failed: {exc!r}") from exc
                self._sleep(float(2**attempt))
                continue
            if resp.status_code == 429 or resp.status_code >= 500:
                if attempt == self._max_retries:
                    raise OddsApiError(f"GET {path} failed: {resp.status_code}")
                self._sleep(float(2**attempt))
                continue
            if resp.status_code >= 400:
                raise OddsApiError(f"GET {path} failed: {resp.status_code} {resp.text[:200]}")
            return resp.json()
        raise OddsApiError(f"exhausted retries for {path}")  # pragma: no cover

    # --- endpoint wrappers (shapes verified live 2026-07-13) --------------------------

    def events(self, league_slug: str) -> list[dict]:
        """Upcoming/pending events for one league. Each: {id, home, away, date, status, ...}."""
        return self.get("/events", {"sport": SPORT, "league": league_slug}) or []

    def odds(self, event_id: int | str, bookmakers: tuple[str, ...] = DEFAULT_BOOKMAKERS) -> dict:
        """One event's odds: {'bookmakers': {display_name: [{name, odds: [...]}, ...]}, ...}."""
        return self.get("/odds", {"eventId": event_id, "bookmakers": ",".join(bookmakers)}) or {}
