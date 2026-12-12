"""Daily Slips: leg selection, slip assembly, and settlement rules."""

from __future__ import annotations

from datetime import UTC, datetime

import pitchodds.slips as slips_mod
from pitchodds.slips import (
    build_call_of_the_day,
    build_slip,
    leg_candidates,
    leg_result,
    resettle_patch,
    settle_slip,
    slip_key,
)


def _leg(match_id: int, p: float, odds: float, market: str = "1x2", pick: str = "home") -> dict:
    return {
        "match_id": match_id,
        "utc_date": "2026-07-15T18:00:00Z",
        "market": market,
        "pick": pick,
        "model_p": p,
        "book_odds": odds,
        "result": "pending",
    }


class TestLegCandidates:
    MATCH = {"id": 1, "utc_date": "2026-07-15T18:00:00Z"}

    def test_picks_most_likely_outcomes_only(self):
        pred = {"p_home": 0.62, "p_draw": 0.22, "p_away": 0.16, "p_over_25": 0.58}
        odds = {"home": 1.55, "draw": 4.2, "away": 6.0, "over": 1.7, "under": 2.1}
        legs = leg_candidates(self.MATCH, pred, odds)
        assert [(g["market"], g["pick"]) for g in legs] == [("1x2", "home"), ("ou25", "over")]
        assert legs[0]["book_odds"] == 1.55

    def test_unconfident_or_unpriced_outcomes_are_dropped(self):
        pred = {"p_home": 0.40, "p_draw": 0.31, "p_away": 0.29, "p_over_25": 0.55}
        odds = {"home": 2.4}  # no over/under prices
        assert leg_candidates(self.MATCH, pred, odds) == []

    def test_silly_prices_are_dropped(self):
        pred = {"p_home": 0.95, "p_draw": 0.03, "p_away": 0.02, "p_over_25": 0.5}
        odds = {"home": 1.01}  # below MIN_LEG_ODDS
        assert leg_candidates(self.MATCH, pred, odds) == []


class TestBuildSlip:
    def test_reaches_target_with_most_confident_legs_first(self):
        legs = [_leg(i, 0.9 - i * 0.05, 1.5) for i in range(8)]
        slip = build_slip(legs, 5)
        assert slip is not None
        assert slip["combined_odds"] >= 5
        # most confident first: 1.5^4 = 5.06 -> 4 legs
        assert len(slip["legs"]) == 4
        assert slip["legs"][0]["model_p"] == 0.9

    def test_one_leg_per_match(self):
        legs = [
            _leg(1, 0.9, 2.0),
            _leg(1, 0.85, 2.0, market="ou25", pick="over"),
            _leg(2, 0.8, 2.0),
        ]
        slip = build_slip(legs, 4)
        assert slip is not None
        assert [g["match_id"] for g in slip["legs"]] == [1, 2]

    def test_none_when_target_unreachable(self):
        assert build_slip([_leg(1, 0.9, 1.3)], 5) is None

    def test_model_prob_is_product_of_leg_probs(self):
        legs = [_leg(1, 0.8, 2.5), _leg(2, 0.5, 2.5)]
        slip = build_slip(legs, 5)
        assert slip is not None
        assert slip["model_prob"] == round(0.8 * 0.5, 4)

    def test_closes_near_the_target_instead_of_overshooting(self):
        """A 3x slip must not be published at 6x odds (regression, 2026-09-07).

        The old builder took legs strongest-first and stopped at the FIRST one that cleared
        the target, so a long closing leg blew straight past it — a "3x" landing at 6.56 has
        a 6x's land rate while promising a 3x's. The closing leg is now whichever available
        leg finishes nearest the target.
        """
        legs = [
            _leg(1, 0.80, 1.60),  # strongest, taken first
            _leg(2, 0.75, 3.40),  # would overshoot: 1.60 * 3.40 = 5.44
            _leg(3, 0.70, 1.90),  # closes nearest: 1.60 * 1.90 = 3.04
        ]
        slip = build_slip(legs, 3)
        assert slip is not None
        assert slip["combined_odds"] == 3.04
        assert slip["combined_odds"] < 3 * 1.4
        assert [g["match_id"] for g in slip["legs"]] == [1, 3]

    def test_still_takes_the_most_confident_legs_on_the_way(self):
        """Tightening the close must not turn the slip into an odds-shopping exercise:
        every leg before the closer is still the most probable one available."""
        legs = [
            _leg(1, 0.90, 1.30),
            _leg(2, 0.85, 1.30),
            _leg(3, 0.55, 1.80),
            _leg(4, 0.80, 1.90),
        ]
        slip = build_slip(legs, 5)
        assert slip is not None
        # 1.30 * 1.30 * 1.90 = 3.21, then the last leg closes it above 5.
        assert [g["match_id"] for g in slip["legs"][:2]] == [1, 2]
        assert slip["combined_odds"] >= 5

    def test_slip_key_identifies_duplicate_leg_sets(self):
        a = build_slip([_leg(1, 0.8, 2.0), _leg(2, 0.7, 2.0)], 4)
        b = build_slip([_leg(2, 0.7, 2.0), _leg(1, 0.8, 2.0)], 4)
        assert a is not None and b is not None
        assert slip_key(a) == slip_key(b)


class TestSettlement:
    def test_leg_rules(self):
        assert leg_result(_leg(1, 0.6, 1.5, pick="home"), 2, 0) == "won"
        assert leg_result(_leg(1, 0.6, 1.5, pick="draw"), 1, 1) == "won"
        assert leg_result(_leg(1, 0.6, 1.5, pick="away"), 1, 0) == "lost"
        assert leg_result(_leg(1, 0.6, 1.7, market="ou25", pick="over"), 2, 1) == "won"
        assert leg_result(_leg(1, 0.6, 1.7, market="ou25", pick="under"), 2, 1) == "lost"

    def test_one_lost_leg_loses_the_slip_even_with_pending_legs(self):
        legs = [_leg(1, 0.7, 1.5), _leg(2, 0.7, 1.5)]
        status, settled, won = settle_slip(legs, {1: (0, 1)})  # home pick lost; match 2 unplayed
        assert status == "lost"
        assert won == 0
        assert settled[0]["result"] == "lost"
        assert settled[1]["result"] == "pending"

    def test_won_only_when_every_leg_wins(self):
        legs = [_leg(1, 0.7, 1.5), _leg(2, 0.7, 1.5)]
        status, settled, won = settle_slip(legs, {1: (2, 0), 2: (1, 0)})
        assert status == "won"
        assert won == 2

    def test_stays_pending_until_all_matches_finish(self):
        legs = [_leg(1, 0.7, 1.5), _leg(2, 0.7, 1.5)]
        status, _, won = settle_slip(legs, {1: (2, 0)})
        assert status == "pending"
        assert won == 1


class TestResettle:
    """A lost slip's remaining legs used to stay 'pending' forever: the settle pass read
    pending slips only, so a slip that died on its first leg was never looked at again.
    51% of the settled record carried legs like that on 2026-09-11."""

    def test_pending_slip_reaching_a_verdict_gets_its_status(self):
        slip = {"status": "pending", "legs": [_leg(1, 0.7, 1.5), _leg(2, 0.7, 1.5)]}
        patch = resettle_patch(slip, {1: (0, 1)})
        assert patch is not None
        assert patch["status"] == "lost"
        assert patch["legs_won"] == 0

    def test_backfills_legs_left_pending_on_an_already_lost_slip(self):
        # Leg 1 already lost and the slip is settled; leg 2's match has since finished 2-0,
        # so that leg won. Before the fix nothing ever resolved it.
        legs = [
            {**_leg(1, 0.7, 1.5, pick="home"), "result": "lost"},
            {**_leg(2, 0.7, 1.5, pick="home"), "result": "pending"},
        ]
        slip = {"status": "lost", "legs": legs}
        patch = resettle_patch(slip, {2: (2, 0)})
        assert patch is not None, "a settled slip with an unresolved leg must be picked up"
        assert patch["legs"][1]["result"] == "won"
        assert patch["legs_won"] == 1

    def test_never_rewrites_a_published_verdict(self):
        legs = [
            {**_leg(1, 0.7, 1.5, pick="home"), "result": "lost"},
            {**_leg(2, 0.7, 1.5, pick="home"), "result": "pending"},
        ]
        patch = resettle_patch({"status": "lost", "legs": legs}, {2: (2, 0)})
        assert patch is not None
        assert "status" not in patch, "the verdict is published and immutable"
        assert "settled_at" not in patch

    def test_no_patch_when_nothing_changed(self):
        legs = [_leg(1, 0.7, 1.5), _leg(2, 0.7, 1.5)]
        assert resettle_patch({"status": "pending", "legs": legs}, {}) is None
        done = [
            {**_leg(1, 0.7, 1.5), "result": "lost"},
            {**_leg(2, 0.7, 1.5), "result": "won"},
        ]
        assert resettle_patch({"status": "lost", "legs": done}, {}) is None


class TestBestAvailable:
    def test_builds_from_all_confident_legs_at_real_odds(self):
        from pitchodds.slips import best_available

        legs = [_leg(1, 0.64, 2.1), _leg(2, 0.52, 2.0)]
        slip = best_available(legs)
        assert slip is not None
        assert slip["target_odds"] == 0
        assert slip["combined_odds"] == round(2.1 * 2.0, 2)
        assert slip["model_prob"] == round(0.64 * 0.52, 4)

    def test_one_leg_per_match_still_holds(self):
        from pitchodds.slips import best_available

        legs = [
            _leg(1, 0.64, 2.1),
            _leg(1, 0.62, 1.87, market="ou25", pick="over"),
            _leg(2, 0.52, 2.0),
        ]
        slip = best_available(legs)
        assert slip is not None
        assert [g["match_id"] for g in slip["legs"]] == [1, 2]

    def test_none_when_fewer_than_two_matches(self):
        from pitchodds.slips import best_available

        assert best_available([_leg(1, 0.9, 1.5)]) is None
        assert best_available([]) is None


def _cand(match_id: int, p: float, odds: float) -> dict:
    return {
        "match_id": match_id,
        "utc_date": "2026-07-17T18:00:00+00:00",
        "market": "1x2",
        "pick": "home",
        "model_p": p,
        "book_odds": odds,
        "result": "pending",
    }


class TestBanker:
    def test_two_strong_legs_build_a_banker_above_coin_flip(self):
        from pitchodds.slips import build_banker

        slip = build_banker([_cand(1, 0.80, 1.30), _cand(2, 0.75, 1.40), _cand(3, 0.60, 1.9)])
        assert slip is not None
        assert slip["target_odds"] == 2
        assert len(slip["legs"]) == 2
        assert {c["match_id"] for c in slip["legs"]} == {1, 2}  # strongest two, distinct matches
        assert slip["model_prob"] == round(0.80 * 0.75, 4)  # 0.6 — lands most days
        assert slip["combined_odds"] == round(1.30 * 1.40, 2)

    def test_no_banker_when_slate_is_weak_never_diluted(self):
        from pitchodds.slips import build_banker

        # Only one leg clears the 72% floor — a Banker is not padded with a weaker leg.
        assert build_banker([_cand(1, 0.80, 1.3), _cand(2, 0.65, 1.5)]) is None

    def test_long_odds_legs_are_not_banker_material(self):
        from pitchodds.slips import build_banker

        # High probability but odds above the cap (mispriced/stale) — excluded.
        assert build_banker([_cand(1, 0.75, 2.4), _cand(2, 0.74, 1.3)]) is None

    def test_one_leg_per_match(self):
        from pitchodds.slips import build_banker

        # Two candidates from the same match (1x2 + O/U) can't both be legs.
        a, b = _cand(1, 0.80, 1.3), _cand(1, 0.78, 1.4)
        b["market"] = "ou25"
        assert build_banker([a, b]) is None


class TestLandsText:
    def test_frequencies_read_naturally(self):
        from pitchodds.slips import lands_text

        assert lands_text(0.62) == "lands about 4 days a week"
        assert lands_text(0.5) == "lands about every other day"
        assert lands_text(0.336) == "lands about 1 day in 3"
        assert lands_text(0.12) == "lands about 1 day in 8"


class TestCallOfTheDay:
    """One leg, the model's strongest call — the tier built to land most days."""

    def test_picks_the_single_most_confident_leg(self):
        legs = [_leg(1, 0.74, 1.35), _leg(2, 0.81, 1.25), _leg(3, 0.71, 1.45)]
        call = build_call_of_the_day(legs)
        assert call is not None
        assert len(call["legs"]) == 1
        assert call["legs"][0]["match_id"] == 2
        assert call["model_prob"] == 0.81
        assert call["combined_odds"] == 1.25
        assert call["target_odds"] == 1

    def test_none_when_nothing_is_strong_enough(self):
        """A 58% 'Call of the Day' would be the same lie as a diluted Banker."""
        assert build_call_of_the_day([_leg(1, 0.58, 1.9), _leg(2, 0.66, 1.7)]) is None

    def test_ignores_legs_priced_beyond_the_cap(self):
        assert build_call_of_the_day([_leg(1, 0.72, 3.4)]) is None

    def test_model_prob_equals_the_leg_probability(self):
        call = build_call_of_the_day([_leg(1, 0.77, 1.3)])
        assert call is not None
        assert call["model_prob"] == 0.77


class TestBtts:
    """BTTS became a usable leg on 2026-09-07 (migration 0038 + the capture_odds branch)."""

    MATCH = {"id": 1, "utc_date": "2026-07-15T18:00:00Z"}

    def test_btts_becomes_a_candidate_when_priced(self):
        pred = {
            "p_home": 0.40,
            "p_draw": 0.30,
            "p_away": 0.30,
            "p_over_25": 0.52,
            "p_btts_yes": 0.66,
        }
        odds = {"home": 2.4, "over": 1.9, "under": 1.9, "yes": 1.7, "no": 2.1}
        legs = leg_candidates(self.MATCH, pred, odds)
        assert ("btts", "yes") in [(g["market"], g["pick"]) for g in legs]
        btts = next(g for g in legs if g["market"] == "btts")
        assert btts["model_p"] == 0.66
        assert btts["book_odds"] == 1.7

    def test_btts_absent_when_the_book_does_not_price_it(self):
        pred = {
            "p_home": 0.40,
            "p_draw": 0.30,
            "p_away": 0.30,
            "p_over_25": 0.52,
            "p_btts_yes": 0.66,
        }
        legs = leg_candidates(self.MATCH, pred, {"over": 1.9, "under": 1.9})
        assert all(g["market"] != "btts" for g in legs)

    def test_predictions_without_btts_still_work(self):
        """Older prediction rows have no p_btts_yes — they must not crash the builder."""
        pred = {"p_home": 0.62, "p_draw": 0.22, "p_away": 0.16, "p_over_25": 0.58}
        legs = leg_candidates(self.MATCH, pred, {"home": 1.55, "over": 1.7, "yes": 1.8})
        assert all(g["market"] != "btts" for g in legs)

    def test_btts_settles_correctly(self):
        yes = _leg(1, 0.66, 1.7, market="btts", pick="yes")
        no = _leg(1, 0.55, 2.1, market="btts", pick="no")
        assert leg_result(yes, 2, 1) == "won"
        assert leg_result(yes, 2, 0) == "lost"
        assert leg_result(yes, 0, 0) == "lost"
        assert leg_result(no, 2, 0) == "won"
        assert leg_result(no, 1, 1) == "lost"


# --- void legs (2026-12-07): a match that is not played drops out of its slip ---------------


def _vleg(mid: int, odds: float, result: str = "pending") -> dict:
    return {
        "match_id": mid,
        "market": "btts",
        "pick": "yes",
        "model_p": 0.6,
        "book_odds": odds,
        "utc_date": "2026-12-06T15:45:00+00:00",
        "result": result,
    }


def test_postponed_last_leg_voids_and_the_slip_wins_at_reduced_odds():
    # The ticket that led here: three legs won, the fourth match was postponed.
    legs = [_vleg(1, 1.51, "won"), _vleg(2, 1.42, "won"), _vleg(3, 1.54, "won"), _vleg(4, 1.54)]
    slip = {"status": "pending", "legs": legs, "combined_odds": 5.09}
    matches = {4: {"status": "POSTPONED", "utc_date": "2026-12-06T00:00:00+00:00"}}
    void = slips_mod.void_ids(legs, matches, datetime(2026, 12, 7, 8, tzinfo=UTC))
    assert void == {4}
    patch = slips_mod.resettle_patch(slip, {}, void)
    assert patch is not None
    assert patch["status"] == "won" and patch["legs_won"] == 3
    assert patch["combined_odds"] == 3.3 and patch["model_prob"] == 0.216
    assert patch["legs"][3]["result"] == "void"


def test_a_lost_leg_still_loses_a_slip_with_a_void_leg():
    legs = [_vleg(1, 1.5), _vleg(2, 1.5)]
    status, settled, won = slips_mod.settle_slip(legs, {1: (1, 0)}, {2})
    assert (status, won) == ("lost", 0)
    assert [x["result"] for x in settled] == ["lost", "void"]


def test_a_slip_with_no_leg_played_is_void_not_won():
    status, _, won = slips_mod.settle_slip([_vleg(1, 1.5), _vleg(2, 1.5)], {}, {1, 2})
    assert (status, won) == ("void", 0)


def test_a_void_leg_stays_void_when_the_match_is_played_later():
    legs = [_vleg(1, 1.5, "void"), _vleg(2, 1.5)]
    status, settled, _ = slips_mod.settle_slip(legs, {1: (2, 2), 2: (1, 1)})
    assert status == "won" and settled[0]["result"] == "void"


def test_a_void_leg_on_a_slip_already_lost_never_rewrites_the_verdict():
    slip = {"status": "lost", "legs": [_vleg(1, 1.5, "lost"), _vleg(2, 1.5)]}
    patch = slips_mod.resettle_patch(slip, {}, {2})
    assert patch == {
        "legs": [slip["legs"][0], {**slip["legs"][1], "result": "void"}],
        "legs_won": 0,
    }


def test_nothing_is_voided_on_stale_or_merely_late_data():
    now = datetime(2026, 12, 9, tzinfo=UTC)
    leg = _vleg(1, 1.5)
    same_day = "2026-12-06T15:45:00+00:00"
    # Still TIMED two days on: our data may be stale, so the leg waits.
    assert not slips_mod.leg_is_void(leg, {"status": "TIMED", "utc_date": same_day}, now)
    assert not slips_mod.leg_is_void(leg, None, now)
    # A kickoff moved by a couple of hours is the same bet.
    later = "2026-12-06T18:00:00+00:00"
    assert not slips_mod.leg_is_void(leg, {"status": "TIMED", "utc_date": later}, now)
    # Moved by more than a day, or stopped and not resumed within a day: void.
    moved = "2026-12-20T15:45:00+00:00"
    assert slips_mod.leg_is_void(leg, {"status": "TIMED", "utc_date": moved}, now)
    assert slips_mod.leg_is_void(leg, {"status": "SUSPENDED", "utc_date": same_day}, now)
    early = datetime(2026, 12, 6, 20, tzinfo=UTC)
    assert not slips_mod.leg_is_void(leg, {"status": "SUSPENDED", "utc_date": same_day}, early)


class TestOvershootCap:
    def _slip(self, target: int, odds: float, variant: int = 1) -> dict:
        return {"target_odds": target, "combined_odds": odds, "variant": variant, "legs": []}

    def test_a_slip_within_a_quarter_of_its_target_keeps_its_tier(self):
        from pitchodds.slips import overshoots

        assert not overshoots(self._slip(3, 3.75))
        assert not overshoots(self._slip(5, 5.16))
        assert overshoots(self._slip(3, 3.76))
        assert overshoots(self._slip(5, 7.48))

    def test_the_banker_call_and_best_of_the_day_are_never_relabelled(self):
        from pitchodds.slips import overshoots

        assert not overshoots(self._slip(0, 9.0))

    def test_the_thin_slate_of_7_december_goes_out_as_best_of_the_day(self):
        from pitchodds.slips import split_overshoots

        kept, relabelled = split_overshoots([self._slip(3, 4.28), self._slip(5, 7.48)])
        assert kept == []
        assert [(s["target_odds"], s["variant"], s["combined_odds"]) for s in relabelled] == [
            (0, 1, 4.28),
            (0, 2, 7.48),
        ]

    def test_only_the_overshooting_slip_is_relabelled_and_at_most_two(self):
        from pitchodds.slips import split_overshoots

        day = [
            self._slip(3, 3.21),
            self._slip(3, 4.4, 2),
            self._slip(5, 6.9),
            self._slip(5, 6.6, 2),
        ]
        kept, relabelled = split_overshoots(day)
        assert [s["combined_odds"] for s in kept] == [3.21]
        assert [(s["variant"], s["combined_odds"]) for s in relabelled] == [(1, 4.4), (2, 6.6)]


class TestSpreadRule:
    """No match in more than MAX_SLIPS_PER_MATCH of a day's slips (owner, 2026-12-09)."""

    @staticmethod
    def _pool(n: int = 12) -> list[dict]:
        return [
            {
                "match_id": i,
                "utc_date": "2026-12-09T20:00:00+00:00",
                "market": "ou25",
                "pick": "over",
                "model_p": round(0.85 - i * 0.02, 4),
                "book_odds": round(1.25 + i * 0.05, 2),
                "result": "pending",
            }
            for i in range(n)
        ]

    def test_no_match_in_more_than_two_slips(self) -> None:
        from pitchodds.slips import (
            MAX_SLIPS_PER_MATCH,
            build_banker,
            build_spread_tiers,
            count_matches,
        )

        pool = self._pool()
        call = build_call_of_the_day(pool)
        banker = build_banker(pool)
        assert call and banker
        usage = count_matches([call, banker])
        tiers = build_spread_tiers(pool, (3, 5), usage)
        assert len(tiers) == 4  # two variants of each tier: the day keeps all its slips
        assert max(usage.values()) <= MAX_SLIPS_PER_MATCH
        # The top match is in the Call and the Banker, so no tier slip carries it.
        assert all(leg["match_id"] != 0 for s in tiers for leg in s["legs"])

    def test_variants_of_a_tier_stay_disjoint(self) -> None:
        from pitchodds.slips import build_spread_tiers

        tiers = build_spread_tiers(self._pool(), (3, 5), {})
        for target in (3, 5):
            first, second = [s for s in tiers if s["target_odds"] == target]
            assert (first["variant"], second["variant"]) == (1, 2)
            a = {leg["match_id"] for leg in first["legs"]}
            assert not a & {leg["match_id"] for leg in second["legs"]}

    def test_thin_slate_keeps_its_slip_by_falling_back(self) -> None:
        from pitchodds.slips import build_spread_tiers

        pool = self._pool(5)  # five matches, every one already in two slips today
        usage = {i: 2 for i in range(5)}
        assert build_spread_tiers(pool, (3,), dict(usage), cap=None)  # the slate can reach 3x
        tiers = build_spread_tiers(pool, (3,), usage)
        assert [s["target_odds"] for s in tiers] == [3]  # so the limit must not cost the slip

    def test_cap_none_is_the_old_behaviour(self) -> None:
        from pitchodds.slips import build_spread_tiers, build_tier_slips, slip_key

        pool = self._pool()
        old = [slip_key(s) for t in (3, 5) for s in build_tier_slips(pool, t)]
        new = [slip_key(s) for s in build_spread_tiers(pool, (3, 5), {}, cap=None)]
        assert sorted(old) == sorted(new)


class TestDayIsClosed:
    def test_a_late_run_may_not_add_slips(self) -> None:
        from pitchodds.slips import day_is_closed

        first = "2026-12-11T06:09:36+00:00"
        assert not day_is_closed(None, datetime(2026, 12, 11, 21, 39, tzinfo=UTC))
        assert not day_is_closed(first, datetime(2026, 12, 11, 8, 0, tzinfo=UTC))
        assert day_is_closed(first, datetime(2026, 12, 11, 21, 39, tzinfo=UTC))
