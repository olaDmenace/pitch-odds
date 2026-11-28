"""Live-tick match closure: the regression for 2026-07-16 (finished matches stuck IN_PLAY).

The live tick must produce partial `matches` upsert rows for FINISHED matches — same field
mapping as ingest — and must leave anything still in play alone.
"""

from __future__ import annotations

from pitchodds.live import finished_match_rows


def _payload(match_id: int, status: str, home: int | None, away: int | None, winner=None):
    return {
        "id": match_id,
        "status": status,
        "utcDate": "2026-07-16T22:30:00Z",
        "score": {"winner": winner, "fullTime": {"home": home, "away": away}},
    }


class TestFinishedMatchRows:
    def test_finished_match_produces_closure_row(self):
        rows = finished_match_rows([_payload(554921, "FINISHED", 2, 1, "HOME_TEAM")])
        assert rows == [
            {
                "id": 554921,
                "status": "FINISHED",
                "home_goals": 2,
                "away_goals": 1,
                "winner": "HOME_TEAM",
            }
        ]

    def test_in_play_and_paused_matches_are_not_closed(self):
        live = [
            _payload(1, "IN_PLAY", 1, 0),
            _payload(2, "PAUSED", 0, 0),
            _payload(3, "TIMED", None, None),
        ]
        assert finished_match_rows(live) == []

    def test_mixed_payload_closes_only_the_finished_ones(self):
        live = [
            _payload(554921, "FINISHED", 2, 1, "HOME_TEAM"),
            _payload(554929, "FINISHED", 1, 0, "HOME_TEAM"),
            _payload(554930, "IN_PLAY", 1, 1),
        ]
        rows = finished_match_rows(live)
        assert [r["id"] for r in rows] == [554921, 554929]
        assert all(r["status"] == "FINISHED" for r in rows)

    def test_draw_winner_field_passes_through(self):
        rows = finished_match_rows([_payload(5, "FINISHED", 1, 1, "DRAW")])
        assert rows[0]["winner"] == "DRAW"

    def test_missing_score_block_yields_nulls_not_crash(self):
        rows = finished_match_rows([{"id": 9, "status": "FINISHED"}])
        assert rows == [
            {"id": 9, "status": "FINISHED", "home_goals": None, "away_goals": None, "winner": None}
        ]


class TestFinalStateRows:
    def test_finished_matches_become_final_live_state_rows(self):
        from pitchodds.live import final_state_rows

        rows = final_state_rows(
            [{"id": 554921, "home_goals": 2, "away_goals": 1}], "2026-07-17T04:00:00+00:00"
        )
        assert rows == [
            {
                "match_id": 554921,
                "status": "FINISHED",
                "minute_est": None,
                "home_goals": 2,
                "away_goals": 1,
                "updated_at": "2026-07-17T04:00:00+00:00",
            }
        ]

    def test_null_goals_default_to_zero_not_crash(self):
        from pitchodds.live import final_state_rows

        rows = final_state_rows([{"id": 9, "home_goals": None, "away_goals": None}], "t")
        assert rows[0]["home_goals"] == 0 and rows[0]["away_goals"] == 0


def test_shootout_is_closed_at_its_90_minute_score():
    """A cup tie won on penalties closes as the draw it was after 90 minutes; `winner`
    still names who went through."""
    rows = finished_match_rows(
        [
            {
                "id": 9,
                "status": "FINISHED",
                "score": {
                    "winner": "HOME_TEAM",
                    "duration": "PENALTY_SHOOTOUT",
                    "fullTime": {"home": 5, "away": 4},
                    "regularTime": {"home": 1, "away": 1},
                    "penalties": {"home": 4, "away": 3},
                },
            }
        ]
    )
    assert rows == [
        {"id": 9, "status": "FINISHED", "home_goals": 1, "away_goals": 1, "winner": "HOME_TEAM"}
    ]
