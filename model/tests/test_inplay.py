"""In-play conditioned probabilities: sanity of the live re-adjustment math."""

from __future__ import annotations

import pytest

from pitchodds.inplay import estimate_minute, inplay_1x2


class TestInplay1x2:
    def test_probabilities_sum_to_one(self):
        p = inplay_1x2(1.5, 1.1, minute=60, home_goals=1, away_goals=0)
        assert sum(p) == pytest.approx(1.0)

    def test_minute_zero_goalless_matches_plain_poisson_prior(self):
        # At kickoff with no goals this is just the pre-match independent-Poisson 1X2.
        ph, pd, pa = inplay_1x2(1.5, 1.1, minute=0, home_goals=0, away_goals=0)
        assert ph > pa  # stronger home rate
        assert 0 < pd < 0.35

    def test_leading_team_probability_grows_as_clock_runs_down(self):
        early = inplay_1x2(1.4, 1.2, minute=30, home_goals=1, away_goals=0)[0]
        late = inplay_1x2(1.4, 1.2, minute=85, home_goals=1, away_goals=0)[0]
        assert late > early > 0.5

    def test_full_time_is_deterministic(self):
        ph, pd, pa = inplay_1x2(1.4, 1.2, minute=90, home_goals=0, away_goals=2)
        assert pa == pytest.approx(1.0)
        assert ph == pytest.approx(0.0)
        assert pd == pytest.approx(0.0)

    def test_equalizer_pulls_draw_up_late(self):
        pd_level = inplay_1x2(1.3, 1.3, minute=80, home_goals=1, away_goals=1)[1]
        assert pd_level > 0.5


class TestEstimateMinute:
    def test_paused_is_half_time(self):
        assert estimate_minute(52.0, "PAUSED") == 45

    def test_first_half_is_wall_clock(self):
        assert estimate_minute(30.0, "IN_PLAY") == 30

    def test_second_half_subtracts_the_interval(self):
        assert estimate_minute(75.0, "IN_PLAY") == 60

    def test_capped_at_ninety(self):
        assert estimate_minute(130.0, "IN_PLAY") == 90
