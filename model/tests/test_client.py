"""Throttle spacing and 429 backoff for the football-data.org client.

Uses a fake clock where sleep() advances time, so the >=min_interval spacing is asserted
without any real waiting, and httpx.MockTransport to stub the network.
"""

from __future__ import annotations

import httpx

from pitchodds.ingest.client import FootballDataClient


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
