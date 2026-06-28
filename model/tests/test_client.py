"""Throttle spacing and 429 backoff for the football-data.org client.

Uses a fake clock where sleep() advances time, so the >=min_interval spacing is asserted
without any real waiting, and httpx.MockTransport to stub the network.
"""

from __future__ import annotations

import httpx
import pytest

from pitchodds.ingest.client import FootballDataClient, FootballDataError


class FakeClock:
    """Monotonic clock whose sleep() advances the clock and records the durations."""

    def __init__(self) -> None:
        self.t = 0.0
        self.sleeps: list[float] = []

    def monotonic(self) -> float:
        return self.t

    def sleep(self, dt: float) -> None:
        self.sleeps.append(dt)
        self.t += dt

    def advance(self, dt: float) -> None:
        self.t += dt


def _client(clock: FakeClock, handler) -> FootballDataClient:
    return FootballDataClient(
        "test-key",
        min_interval=6.5,
        transport=httpx.MockTransport(handler),
        monotonic=clock.monotonic,
        sleep=clock.sleep,
    )


def test_first_request_does_not_sleep():
    clock = FakeClock()
    fd = _client(clock, lambda req: httpx.Response(200, json={"competitions": []}))
    fd.list_competitions()
    assert clock.sleeps == []


def test_second_quick_request_is_spaced_to_min_interval():
    clock = FakeClock()
    fd = _client(clock, lambda req: httpx.Response(200, json={"teams": []}))
    fd.list_teams(2021)  # t=0
    fd.list_teams(2021)  # immediately again -> must wait the full interval
    assert clock.sleeps == [6.5]


def test_no_extra_sleep_when_enough_time_already_passed():
    clock = FakeClock()
    fd = _client(clock, lambda req: httpx.Response(200, json={"teams": []}))
    fd.list_teams(2021)
    clock.advance(10.0)  # real work took longer than the interval
    fd.list_teams(2021)
    assert clock.sleeps == []


def test_429_is_retried_then_succeeds():
    clock = FakeClock()
    state = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        state["n"] += 1
        if state["n"] == 1:
            return httpx.Response(429, headers={"Retry-After": "1"})
        return httpx.Response(200, json={"competitions": [{"id": 2021}]})

    fd = _client(clock, handler)
    result = fd.list_competitions()
    assert result == [{"id": 2021}]
    assert state["n"] == 2
    assert 1.0 in clock.sleeps  # honored Retry-After


def test_connection_reset_is_retried_then_succeeds():
    # The exact failure that crashed a CI ingest: football-data dropped the TCP connection.
    clock = FakeClock()
    state = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        state["n"] += 1
        if state["n"] == 1:
            raise httpx.ConnectError("[Errno 104] Connection reset by peer")
        return httpx.Response(200, json={"matches": [{"id": 1}]})

    fd = _client(clock, handler)
    assert fd.list_matches(2021, 2026) == [{"id": 1}]
    assert state["n"] == 2  # retried once
    assert clock.sleeps  # backed off before retrying


def test_5xx_is_retried_then_succeeds():
    clock = FakeClock()
    state = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        state["n"] += 1
        return httpx.Response(503) if state["n"] == 1 else httpx.Response(200, json={"teams": []})

    fd = _client(clock, handler)
    fd.list_teams(2021)
    assert state["n"] == 2


def test_persistent_connection_error_raises_after_retries():
    clock = FakeClock()

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down")

    fd = FootballDataClient(
        "k",
        min_interval=0.0,
        max_retries=2,
        transport=httpx.MockTransport(handler),
        monotonic=clock.monotonic,
        sleep=clock.sleep,
    )
    with pytest.raises(FootballDataError):
        fd.list_competitions()


def test_4xx_is_not_retried():
    # A real client error (e.g. 404 for a competition with no current season) must surface at once.
    clock = FakeClock()
    state = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        state["n"] += 1
        return httpx.Response(404, text="not found")

    fd = _client(clock, handler)
    with pytest.raises(FootballDataError):
        fd.list_matches(2000, 2024)
    assert state["n"] == 1  # no retries on 4xx
