"""odds-api.io client: live pre-match odds for the Nigerian-market bookmakers.

Path B of the odds work: capture SportyBet / Bet9ja (free tier allows 2 bookmakers; 1xBet joins
on the paid Starter plan) pre-kickoff snapshots into the append-only ``odds`` table. The free
tier allows 100 requests/hour and dev/testing use — our daily capture of the next few days'
fixtures needs well under that.

UNVERIFIED against the live API: this client is written from the public docs
(https://docs.odds-api.io) without a key. The first run with a real ODDS_API_IO_KEY should be
supervised — endpoint shapes (/events, /odds) may need small adjustments.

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
DEFAULT_BOOKMAKERS = ("sportybet", "bet9ja")  # free tier: max 2; add '1xbet' on Starter

# football-data.org competition id -> odds-api.io league search hint (verified on first run).
LEAGUE_HINTS: dict[int, str] = {
    2021: "England Premier League",
    2016: "England Championship",
    2002: "Germany Bundesliga",
    2014: "Spain La Liga",
    2019: "Italy Serie A",
    2015: "France Ligue 1",
    2003: "Netherlands Eredivisie",
    2017: "Portugal Primeira Liga",
    2013: "Brazil Serie A",
    2001: "UEFA Champions League",
    2000: "FIFA World Cup",
    2018: "UEFA European Championship",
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

    # --- thin endpoint wrappers (shapes to be confirmed on first keyed run) -----------

    def search_events(self, term: str, sport: str = "soccer") -> list[dict]:
        return self.get("/events/search", {"term": term, "sport": sport}) or []

    def events(self, league_hint: str, sport: str = "soccer") -> list[dict]:
        return self.get("/events", {"sport": sport, "league": league_hint}) or []

    def odds_multi(self, event_ids: list[str], bookmakers: tuple[str, ...]) -> Any:
        return self.get(
            "/odds/multi",
            {"eventIds": ",".join(event_ids[:10]), "bookmakers": ",".join(bookmakers)},
        )
