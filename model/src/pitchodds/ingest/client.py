"""Throttled football-data.org v4 client.

Free-tier limit is 10 requests/minute, so every call is spaced by at least
``min_interval`` seconds (default 6.5s) and HTTP 429 is retried with exponential backoff,
respecting ``Retry-After`` when present (HANDOVER.md §5). The throttle clock and sleep are
injectable so the spacing logic is testable without real waiting.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from typing import Any

import httpx

BASE_URL = "https://api.football-data.org/v4"


class FootballDataError(RuntimeError):
    """Non-retryable error from the football-data.org API."""


class FootballDataClient:
    def __init__(
        self,
        api_key: str,
        *,
        min_interval: float = 6.5,
        max_retries: int = 5,
        transport: httpx.BaseTransport | None = None,
        monotonic: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._min_interval = min_interval
        self._max_retries = max_retries
        self._monotonic = monotonic
        self._sleep = sleep
        self._last_request_at: float | None = None
        self._http = httpx.Client(
            base_url=BASE_URL,
            headers={"X-Auth-Token": api_key},
            timeout=30.0,
            transport=transport,
        )

    def __enter__(self) -> FootballDataClient:
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    def close(self) -> None:
        self._http.close()

    def _throttle(self) -> None:
        """Block until at least ``min_interval`` has elapsed since the last request."""
        if self._last_request_at is not None:
            elapsed = self._monotonic() - self._last_request_at
            wait = self._min_interval - elapsed
            if wait > 0:
                self._sleep(wait)
        self._last_request_at = self._monotonic()

    def get(self, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        """GET ``path`` (relative to the v4 base), throttled, retrying transient failures.

        Retries with backoff on: a dropped/blipped connection (any httpx transport error, e.g.
        ``[Errno 104] Connection reset by peer``), HTTP 429, and 5xx. These are transient and must
        not crash a multi-minute ingest. 4xx (except 429) is a real client error and is raised
        immediately so callers can handle it (e.g. a 404 for a competition with no current season).
        """
        for attempt in range(self._max_retries + 1):
            self._throttle()
            try:
                response = self._http.get(path, params=params)
            except httpx.TransportError as exc:
                if attempt == self._max_retries:
                    raise FootballDataError(
                        f"GET {path} failed after {attempt + 1} attempts: {exc!r}"
                    ) from exc
                self._sleep(float(2**attempt))
                continue

            if response.status_code == 429:
                if attempt == self._max_retries:
                    raise FootballDataError(f"Rate limited after {attempt + 1} attempts: {path}")
                self._sleep(self._backoff_seconds(response, attempt))
                continue

            if response.status_code >= 500:
                if attempt == self._max_retries:
                    raise FootballDataError(
                        f"GET {path} failed: {response.status_code} after {attempt + 1} attempts"
                    )
                self._sleep(float(2**attempt))
                continue

            if response.status_code >= 400:
                raise FootballDataError(
                    f"GET {path} failed: {response.status_code} {response.text[:200]}"
                )
            return response.json()

        raise FootballDataError(f"Exhausted retries for {path}")  # pragma: no cover

    def _backoff_seconds(self, response: httpx.Response, attempt: int) -> float:
        """Honor ``Retry-After`` if the server sent it, else exponential backoff."""
        retry_after = response.headers.get("Retry-After")
        if retry_after and retry_after.isdigit():
            return float(retry_after)
        return float(2**attempt)

    # --- typed endpoint helpers (HANDOVER.md §5) ---

    def list_competitions(self) -> list[dict[str, Any]]:
        return self.get("/competitions").get("competitions", [])

    def list_teams(self, competition_id: int) -> list[dict[str, Any]]:
        return self.get(f"/competitions/{competition_id}/teams").get("teams", [])

    def list_matches(self, competition_id: int, season_year: int) -> list[dict[str, Any]]:
        data = self.get(f"/competitions/{competition_id}/matches", params={"season": season_year})
        return data.get("matches", [])
