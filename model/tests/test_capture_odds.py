"""parse_event_odds against the real odds-api.io payload shape (captured 2026-07-13)."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from capture_odds import parse_event_odds  # noqa: E402

PAYLOAD = {
    "id": 66886840,
    "home": "Botafogo FR RJ",
    "away": "Santos FC SP",
    "bookmakers": {
        "Bet9ja": [
            {"name": "ML", "odds": [{"home": "2.02", "draw": "3.55", "away": "3.55"}]},
        ],
        "SportyBet": [
            {"name": "ML", "odds": [{"home": "2.00", "draw": "3.50", "away": "3.60"}]},
            {"name": "Draw No Bet", "odds": [{"home": "1.49", "away": "2.60"}]},
            {
                "name": "Totals",
                "odds": [
                    {"hdp": 0.5, "over": "1.05", "under": "8.80"},
                    {"hdp": 2.5, "over": "1.83", "under": "1.91"},
                    {"hdp": 3.5, "over": "3.00", "under": "1.36"},
                ],
            },
            {"name": "Both Teams To Score", "odds": [{"yes": "1.71", "no": "2.05"}]},
        ],
    },
}


def test_parses_both_books_1x2_and_totals_line():
    out = parse_event_odds(PAYLOAD, ("SportyBet", "Bet9ja"))
    assert out["sportybet"]["1x2"] == {"home": 2.00, "draw": 3.50, "away": 3.60}
    assert out["sportybet"]["ou25"] == {"over": 1.83, "under": 1.91}
    assert out["bet9ja"]["1x2"] == {"home": 2.02, "draw": 3.55, "away": 3.55}
    assert "ou25" not in out["bet9ja"]  # Bet9ja priced no totals here


def test_ignores_unrequested_books_and_junk():
    out = parse_event_odds(PAYLOAD, ("SportyBet",))
    assert "bet9ja" not in out
    assert parse_event_odds({}, ("SportyBet",)) == {}
    assert (
        parse_event_odds(
            {"bookmakers": {"SportyBet": [{"name": "ML", "odds": []}]}}, ("SportyBet",)
        )
        == {}
    )
