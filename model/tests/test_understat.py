"""Understat getLeagueData JSON parsing (pure) + throttle reuse."""

from __future__ import annotations

from pathlib import Path

import httpx
import pytest

from pitchodds.ingest.understat import UnderstatClient, parse_league_data
from pitchodds.ingest.xg_types import XgRow

_FIXTURE = Path(__file__).parent / "fixtures" / "understat_league.json"


def test_parse_league_data_extracts_played_matches():
    rows = parse_league_data(_FIXTURE.read_text(encoding="utf-8"))
    assert rows == [
        XgRow("2024-08-17", "Manchester City", "Chelsea", 2.31, 0.74),
        XgRow("2024-08-18", "Atlético Madrid", "Sevilla", 1.10, 1.42),
    ]


def test_parse_keeps_accented_team_names():
    rows = parse_league_data(_FIXTURE.read_text(encoding="utf-8"))
    assert rows[1].home_team == "Atlético Madrid"


def test_parse_skips_unplayed_matches():
    rows = parse_league_data(_FIXTURE.read_text(encoding="utf-8"))
    assert all(r.date != "2025-05-01" for r in rows)


class FakeClock:
    def __init__(self) -> None:
        self.t = 0.0
        self.sleeps: list[float] = []

    def monotonic(self) -> float:
        return self.t

    def sleep(self, dt: float) -> None:
        self.sleeps.append(dt)
        self.t += dt


def test_client_spaces_requests_and_parses():
    clock = FakeClock()
    payload = _FIXTURE.read_text(encoding="utf-8")
    c = UnderstatClient(
        min_interval=3.0,
        transport=httpx.MockTransport(lambda req: httpx.Response(200, text=payload)),
        monotonic=clock.monotonic,
        sleep=clock.sleep,
    )
    c.league_season("EPL", 2024)
    rows = c.league_season("EPL", 2024)
    assert clock.sleeps == [3.0]
    assert rows[0].home_team == "Manchester City"


def test_client_rejects_and_never_caches_a_maintenance_page(tmp_path):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="<!DOCTYPE html><html>We will come back soon</html>")

    client = UnderstatClient(
        min_interval=0.0, cache_dir=tmp_path, transport=httpx.MockTransport(handler)
    )
    with pytest.raises(RuntimeError, match="HTML page instead of data"):
        client.league_season("EPL", 2026)
    assert list(tmp_path.iterdir()) == []
