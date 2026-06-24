"""FBref match-log parsing (pure) + throttle/backoff reuse."""

from __future__ import annotations

from pathlib import Path

import httpx

from pitchodds.ingest.fbref import FbrefClient, MatchLogRow, parse_match_log

_FIXTURE = Path(__file__).parent / "fixtures" / "fbref_match_log.html"


def test_parse_match_log_extracts_rows_with_xg():
    rows = parse_match_log(_FIXTURE.read_text(encoding="utf-8"))
    assert rows == [
        MatchLogRow("2024-08-17", "Manchester City", "Chelsea", 2.3, 0.7),
        MatchLogRow("2024-08-18", "Arsenal", "Wolverhampton Wanderers", 1.1, 1.4),
    ]


def test_parse_match_log_skips_rows_without_xg():
    # The future fixture (empty xg cells) must not appear.
    rows = parse_match_log(_FIXTURE.read_text(encoding="utf-8"))
    assert all(r.home_team != "Liverpool" for r in rows)


class FakeClock:
    def __init__(self) -> None:
        self.t = 0.0
        self.sleeps: list[float] = []

    def monotonic(self) -> float:
        return self.t

    def sleep(self, dt: float) -> None:
        self.sleeps.append(dt)
        self.t += dt


def _client(clock: FakeClock, handler) -> FbrefClient:
    return FbrefClient(
        min_interval=6.0,
        transport=httpx.MockTransport(handler),
        monotonic=clock.monotonic,
        sleep=clock.sleep,
    )


def test_second_request_is_spaced_to_min_interval():
    clock = FakeClock()
    c = _client(clock, lambda req: httpx.Response(200, text="<table></table>"))
    c.get_html("/a")
    c.get_html("/b")
    assert clock.sleeps == [6.0]


def test_429_is_retried_then_succeeds():
    clock = FakeClock()
    state = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        state["n"] += 1
        if state["n"] == 1:
            return httpx.Response(429, headers={"Retry-After": "1"})
        return httpx.Response(200, text="<table></table>")

    c = _client(clock, handler)
    assert c.get_html("/x") == "<table></table>"
    assert state["n"] == 2 and 1.0 in clock.sleeps
