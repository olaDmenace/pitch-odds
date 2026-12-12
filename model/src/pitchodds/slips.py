"""Daily Slips — accumulator slips built to a target combined bookmaker odds.

The honest version of the "5 odds daily" ask. Rules baked in, per the honesty contract:

- Legs are always the model's MOST LIKELY outcome for a match (its confident calls),
  never longshots juiced to inflate the combined odds.
- One leg per match — probabilities within a match are correlated, so mixing markets
  from the same fixture would make the slip probability a lie.
- The slip carries the model's probability of the WHOLE slip landing (product of leg
  probabilities; matches are independent), shown alongside the probability of it losing.
- Every slip is settled publicly, wins and losses alike.
- A leg whose match is not played is void: the slip settles on the legs that were played,
  at the product of their odds (rule and conditions above ``leg_is_void``).

Pure logic lives here (unit-tested); scripts/build_slips.py does the I/O.
"""

from __future__ import annotations

from collections.abc import Collection
from datetime import UTC, datetime, timedelta
from typing import Any

TARGETS = (3, 5)  # 10x/20x retired 2026-08-22: lottery odds dragged the record's read
MAX_LEGS = 14
MAX_VARIANTS = 2  # up to two slips per tier per day, disjoint matches, same thresholds
MIN_LEG_PROB = 0.5
MIN_LEG_ODDS = 1.1
MAX_LEG_ODDS = 3.5

# The Banker (target_odds = 2): the tier whose honest probability is ABOVE a coin flip —
# exactly two very strong legs, so it lands most days. The Pro tier of the product.
BANKER_TARGET = 2
BANKER_LEGS = 2
BANKER_MIN_LEG_PROB = 0.72
BANKER_MAX_LEG_ODDS = 1.6

# Call of the Day (target_odds = 1): ONE leg — the model's strongest call on the slate.
#
# Land rate is decided by the odds, not by how good the model is: a 3x accumulator lands
# about 1 in 3 as arithmetic, before the model has any say. So the only honest way to build
# something that wins most days is to make the ticket shorter. A single leg at >= 70% lands
# roughly 7 days in 10. It pays little, and the pitch must say so — the promise here is
# "we are right most days", never "you will get rich".
CALL_TARGET = 1
CALL_MIN_PROB = 0.70
CALL_MAX_LEG_ODDS = 1.75


def leg_candidates(
    match: dict[str, Any], pred: dict[str, Any], odds: dict[str, float]
) -> list[dict[str, Any]]:
    """Candidate legs for one match: the model's most likely 1X2 and O/U 2.5 calls.

    ``odds`` maps outcome key (home/draw/away/over/under) to the consensus decimal odds.
    Only outcomes where the model is confident (>= MIN_LEG_PROB) and the price is sane
    become candidates.
    """
    probs_1x2 = {"home": pred["p_home"], "draw": pred["p_draw"], "away": pred["p_away"]}
    pick_1x2 = max(probs_1x2, key=lambda k: probs_1x2[k])
    probs_ou = {"over": pred["p_over_25"], "under": 1.0 - pred["p_over_25"]}
    pick_ou = max(probs_ou, key=lambda k: probs_ou[k])

    markets = [
        ("1x2", pick_1x2, probs_1x2[pick_1x2]),
        ("ou25", pick_ou, probs_ou[pick_ou]),
    ]
    # BTTS joins only where the model published a probability AND the book priced it
    # (migration 0038 / capture_odds "Both Teams To Score"). Before that the app published
    # BTTS numbers the slip builder could never use — two markets to pick from, not three.
    if pred.get("p_btts_yes") is not None:
        probs_btts = {"yes": pred["p_btts_yes"], "no": 1.0 - pred["p_btts_yes"]}
        pick_btts = max(probs_btts, key=lambda k: probs_btts[k])
        markets.append(("btts", pick_btts, probs_btts[pick_btts]))

    out = []
    for market, pick, prob in markets:
        price = odds.get(pick)
        if price is None or prob < MIN_LEG_PROB or not MIN_LEG_ODDS <= price <= MAX_LEG_ODDS:
            continue
        out.append(
            {
                "match_id": match["id"],
                "utc_date": match["utc_date"],
                "market": market,
                "pick": pick,
                "model_p": round(float(prob), 4),
                "book_odds": round(float(price), 2),
                "result": "pending",
            }
        )
    return out


def slip_key(slip: dict[str, Any]) -> tuple[tuple[int, str, str], ...]:
    """Identity of a slip by its legs — used to stop two tiers publishing the same slip."""
    return tuple(sorted((leg["match_id"], leg["market"], leg["pick"]) for leg in slip["legs"]))


def build_slip(candidates: list[dict[str, Any]], target: int) -> dict[str, Any] | None:
    """Assemble a slip landing as close as possible to ``target`` combined odds, from the
    model's most confident legs.

    Legs are taken most-probable-first, which is what keeps a slip honest: it is the model's
    best read of the day, not a longshot juiced to hit a number. One leg per match.

    The CLOSING leg is chosen differently, and deliberately. Taking the first leg that pushes
    the running total past the target used to overshoot badly — audited 2026-09-07, 18 slips
    had cleared their tier by 40%+, including a "3x" published at 6.56 and two days where the
    3x and 5x slips were byte-identical. A 3x slip at 6.5 odds lands like a 6x (~15%) while
    wearing a badge that promises ~33%, which makes the public record read as failure when
    the model was behaving exactly as advertised. So once the slip is big enough to be a slip,
    we close it with whichever remaining leg finishes NEAREST the target (ties to the more
    probable leg). Every closing leg is still one of the model's confident calls — the
    candidate pool is unchanged — so this tightens the tier without touching calibration.

    Returns None when the day's slate can't reach the target within MAX_LEGS.
    """
    pool = sorted(candidates, key=lambda c: -c["model_p"])
    chosen: list[dict[str, Any]] = []
    used: set[int] = set()
    combined = 1.0
    prob = 1.0

    def finish(leg: dict[str, Any]) -> dict[str, Any]:
        return {
            "target_odds": target,
            "legs": [*chosen, leg],
            "combined_odds": round(combined * leg["book_odds"], 2),
            "model_prob": round(prob * leg["model_p"], 4),
        }

    for c in pool:
        if c["match_id"] in used:
            continue
        # With at least one leg banked, any unused leg that reaches the target could close
        # the slip — take the one that lands closest to it rather than the first one found.
        if chosen:
            finishers = [
                x for x in pool if x["match_id"] not in used and combined * x["book_odds"] >= target
            ]
            if finishers:
                return finish(min(finishers, key=lambda x: (x["book_odds"], -x["model_p"])))
        chosen.append(c)
        used.add(c["match_id"])
        combined *= c["book_odds"]
        prob *= c["model_p"]
        if len(chosen) >= MAX_LEGS:
            return None
    return None


def build_tier_slips(
    candidates: list[dict[str, Any]], target: int, max_variants: int = MAX_VARIANTS
) -> list[dict[str, Any]]:
    """Up to ``max_variants`` slips at ``target``, each on matches the earlier ones didn't use.

    The second slip is built from what's left after the first took the strongest legs, so it
    is honestly weaker — but it clears the same thresholds or it isn't built at all. Deep
    Saturday slates fill both; thin days yield one (or none). Returned with ``variant`` set."""
    out: list[dict[str, Any]] = []
    remaining = list(candidates)
    for variant in range(1, max_variants + 1):
        slip = build_slip(remaining, target)
        if slip is None:
            break
        slip["variant"] = variant
        out.append(slip)
        used = {leg["match_id"] for leg in slip["legs"]}
        remaining = [c for c in remaining if c["match_id"] not in used]
    return out


# Spread rule (owner, 2026-12-09). Every tier used to start from the same strongest legs, so
# the day's top match sat in most of the day's slips: on 2026-12-08 Bayern (85%, lost 3-5) was
# in four of six and took all four down, one of them a 5x that won its other four legs. A match
# may now appear in at most this many of a day's slips. It does not make any one slip likelier
# to land; it stops them all failing together.
#
# The day never loses a slip to the rule: a tier slip that cannot be built inside the limit is
# built without it, exactly as before.
MAX_SLIPS_PER_MATCH = 2


def count_matches(
    slips: list[dict[str, Any]], usage: dict[int, int] | None = None
) -> dict[int, int]:
    """Add each slip's matches to ``usage`` (match_id -> number of the day's slips it is in)."""
    usage = {} if usage is None else usage
    for slip in slips:
        for match_id in {leg["match_id"] for leg in slip["legs"]}:
            usage[match_id] = usage.get(match_id, 0) + 1
    return usage


def build_spread_tiers(
    candidates: list[dict[str, Any]],
    targets: Collection[int],
    usage: dict[int, int],
    cap: int | None = MAX_SLIPS_PER_MATCH,
    max_variants: int = MAX_VARIANTS,
) -> list[dict[str, Any]]:
    """The day's tier slips, with no match in more than ``cap`` of the day's slips.

    ``usage`` holds the matches already taken by slips built earlier today (Call of the Day,
    The Banker) and is updated in place. First variants are built for every target before any
    second variant, so the stronger slip of each tier gets the stronger legs. Variants of one
    tier never share a match, as before. Two slips with identical legs are published once.
    ``cap=None`` is the old behaviour.
    """
    out: list[dict[str, Any]] = []
    seen: set[tuple[tuple[int, str, str], ...]] = set()
    taken: dict[int, set[int]] = {t: set() for t in targets}  # matches a tier has already used
    open_tiers = list(targets)
    for variant in range(1, max_variants + 1):
        for target in list(open_tiers):
            free = [c for c in candidates if c["match_id"] not in taken[target]]
            slip = None
            if cap is not None:
                slip = build_slip([c for c in free if usage.get(c["match_id"], 0) < cap], target)
            if slip is None:
                slip = build_slip(free, target)
            if slip is None:
                open_tiers.remove(target)
                continue
            taken[target] |= {leg["match_id"] for leg in slip["legs"]}
            if slip_key(slip) in seen:
                continue
            seen.add(slip_key(slip))
            slip["variant"] = variant
            count_matches([slip], usage)
            out.append(slip)
    return out


# A day's slips are built in the morning and then left alone. A build that starts later than
# this after the day's first slip adds nothing: on 2026-12-11 GitHub fired the morning cron at
# 21:30, the builder saw that the thin morning slate had produced no Call, Banker or 5x, and
# built them from the NEXT day's matches under that day's date. Saturday then carried two Calls
# of the Day and one match in four pending slips. A rerun the same morning (odds arrived late,
# a manual dispatch) is inside the window and may still fill a missing tier.
REBUILD_WINDOW_HOURS = 6


def day_is_closed(first_created: Any, now: datetime) -> bool:
    """True when today's first slip is old enough that no further slip may be added today."""
    if not first_created:
        return False
    return _when(now) - _when(first_created) > timedelta(hours=REBUILD_WINDOW_HOURS)


# Overshoot cap (owner, 2026-12-08). On a thin slate even the nearest closing leg can land far
# past the target: on 2026-12-07, four fixtures, the "3x" closed at 4.28 and the "5x" at 7.48.
# A slip that far over lands like the longer slip it really is, while wearing a badge that
# promises the shorter one. So a tier slip that closes more than this fraction over its target
# is not published under that tier: it goes out as "Best of the day" (target_odds = 0), same
# legs, at its real combined odds.
OVERSHOOT_CAP = 0.25


def overshoots(slip: dict[str, Any]) -> bool:
    """True when a tier slip closed more than OVERSHOOT_CAP over its target."""
    target = slip["target_odds"]
    return target > 0 and slip["combined_odds"] > target * (1 + OVERSHOOT_CAP)


def split_overshoots(
    slips: list[dict[str, Any]], max_relabelled: int = MAX_VARIANTS
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Split a day's distinct tier slips into (kept under their tier, relabelled).

    The relabelled ones carry target_odds = 0 and variant 1..n, shortest odds first, and are
    capped at ``max_relabelled``: the day gets its best honest slips, not a page of them.
    """
    kept = [s for s in slips if not overshoots(s)]
    over = sorted((s for s in slips if overshoots(s)), key=lambda s: s["combined_odds"])
    relabelled = [
        {**s, "target_odds": 0, "variant": i} for i, s in enumerate(over[:max_relabelled], start=1)
    ]
    return kept, relabelled


def best_available(candidates: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Thin-slate fallback: the best honest slip the day allows, published with its REAL
    combined odds (target_odds = 0 marks it). Built only when no 3x/5x target was reachable
    and only if the slate supports a real accumulator (>= 2 legs, one per match) — a padded
    slip would betray the whole point, and a single leg isn't a slip."""
    chosen: list[dict[str, Any]] = []
    used: set[int] = set()
    combined = 1.0
    prob = 1.0
    for c in sorted(candidates, key=lambda c: -c["model_p"]):
        if c["match_id"] in used or len(chosen) >= MAX_LEGS:
            continue
        chosen.append(c)
        used.add(c["match_id"])
        combined *= c["book_odds"]
        prob *= c["model_p"]
    if len(chosen) < 2:
        return None
    return {
        "target_odds": 0,
        "legs": chosen,
        "combined_odds": round(combined, 2),
        "model_prob": round(prob, 4),
    }


def build_call_of_the_day(candidates: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The single strongest call on the slate — one leg, >= CALL_MIN_PROB, sanely priced.

    Not an accumulator and not pretending to be one. It exists so the product has a tier
    that genuinely lands most days; everything longer is a trade of frequency for return,
    which the tier cards say out loud. None when nothing on the slate is strong enough —
    a "Call of the Day" at 58% would be the same dishonesty as a diluted Banker.
    """
    eligible = [
        c
        for c in candidates
        if c["model_p"] >= CALL_MIN_PROB and c["book_odds"] <= CALL_MAX_LEG_ODDS
    ]
    if not eligible:
        return None
    best = max(eligible, key=lambda c: (c["model_p"], -c["book_odds"]))
    return {
        "target_odds": CALL_TARGET,
        "legs": [best],
        "combined_odds": round(float(best["book_odds"]), 2),
        "model_prob": round(float(best["model_p"]), 4),
        "variant": 1,
    }


def build_banker(candidates: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The Banker: exactly two of the day's strongest legs (>= BANKER_MIN_LEG_PROB each,
    short odds), one per match. Its honest win probability sits above 50% — the tier for
    people who want to *win most days* rather than chase a number. None when the slate
    doesn't offer two legs that strong: a diluted Banker would be a lie with a good name."""
    eligible = [
        c
        for c in candidates
        if c["model_p"] >= BANKER_MIN_LEG_PROB and c["book_odds"] <= BANKER_MAX_LEG_ODDS
    ]
    chosen: list[dict[str, Any]] = []
    used: set[int] = set()
    for c in sorted(eligible, key=lambda c: -c["model_p"]):
        if c["match_id"] in used:
            continue
        chosen.append(c)
        used.add(c["match_id"])
        if len(chosen) == BANKER_LEGS:
            break
    if len(chosen) < BANKER_LEGS:
        return None
    combined = 1.0
    prob = 1.0
    for c in chosen:
        combined *= c["book_odds"]
        prob *= c["model_p"]
    return {
        "target_odds": BANKER_TARGET,
        "legs": chosen,
        "combined_odds": round(combined, 2),
        "model_prob": round(prob, 4),
    }


def lands_text(prob: float) -> str:
    """Plain-frequency wording for a slip probability — people feel frequencies, not
    percentages. 0.62 -> 'lands about 4 days a week'; 0.33 -> 'lands about 1 day in 3'."""
    if prob >= 0.55:
        return f"lands about {round(prob * 7)} days a week"
    if prob >= 0.45:
        return "lands about every other day"
    if prob > 0:
        return f"lands about 1 day in {max(2, round(1 / prob))}"
    return "practically never lands"


def leg_result(leg: dict[str, Any], home_goals: int, away_goals: int) -> str:
    """'won' or 'lost' for a settled leg."""
    if leg["market"] == "1x2":
        outcome = (
            "home" if home_goals > away_goals else "away" if away_goals > home_goals else "draw"
        )
        return "won" if leg["pick"] == outcome else "lost"
    if leg["market"] == "btts":
        both = home_goals > 0 and away_goals > 0
        hit = both if leg["pick"] == "yes" else not both
        return "won" if hit else "lost"
    total = home_goals + away_goals
    hit = total >= 3 if leg["pick"] == "over" else total <= 2
    return "won" if hit else "lost"


# A leg whose match is not played is VOID: it drops out, and the slip settles on the legs that
# were played, at the product of their odds (the ordinary bookmaker rule, owner decision
# 2026-12-07). Before this a postponed match left its slip "pending" for ever, which also kept
# it behind the members' gate and off the public record.
#
# Nothing is voided on a guess. Each condition is something the data feed states:
#   - the match is POSTPONED, CANCELLED or AWARDED (decided off the pitch);
#   - the match was moved to a kickoff more than VOID_AFTER_HOURS after the one the leg was
#     published with (a replay weeks later is a different bet at a different price);
#   - the match is SUSPENDED and still has no result VOID_AFTER_HOURS after that kickoff.
# A match that merely looks unplayed because our own data is stale stays pending.
VOID_STATUSES = frozenset({"POSTPONED", "CANCELLED", "AWARDED"})
VOID_AFTER_HOURS = 24


def _when(value: Any) -> datetime:
    d = value if isinstance(value, datetime) else datetime.fromisoformat(str(value))
    return d if d.tzinfo else d.replace(tzinfo=UTC)


def leg_is_void(leg: dict[str, Any], match: dict[str, Any] | None, now: datetime) -> bool:
    """True when the leg's match was not played as published. ``match`` is its current row
    (``status``, ``utc_date``); a leg without a published kickoff can only void on status."""
    if match is None:
        return False
    status = match.get("status")
    if status in VOID_STATUSES:
        return True
    if not leg.get("utc_date"):
        return False
    deadline = _when(leg["utc_date"]) + timedelta(hours=VOID_AFTER_HOURS)
    if match.get("utc_date") and _when(match["utc_date"]) > deadline:
        return True
    return status == "SUSPENDED" and _when(now) >= deadline


def void_ids(
    legs: list[dict[str, Any]], matches: dict[int, dict[str, Any]], now: datetime
) -> set[int]:
    """Match ids among ``legs`` whose leg is void (see ``leg_is_void``)."""
    return {leg["match_id"] for leg in legs if leg_is_void(leg, matches.get(leg["match_id"]), now)}


def live_terms(legs: list[dict[str, Any]]) -> tuple[float, float]:
    """(combined odds, model probability) over the legs that are not void."""
    odds = 1.0
    prob = 1.0
    for leg in legs:
        if leg.get("result") != "void":
            odds *= leg["book_odds"]
            prob *= leg["model_p"]
    return round(odds, 2), round(prob, 4)


def settle_slip(
    legs: list[dict[str, Any]],
    results: dict[int, tuple[int, int]],
    void: Collection[int] = (),
) -> tuple[str, list[dict[str, Any]], int]:
    """Settle a slip against finished results (match_id -> (home_goals, away_goals)) and the
    match ids in ``void``.

    Returns (status, legs-with-results, legs_won). A single lost leg loses the slip
    immediately; it stays 'pending' until every leg is resolved; then it is 'won' when at
    least one leg was played and all played legs won, and 'void' when no leg was played.
    A void leg stays void, whatever is played later.
    """
    settled = []
    lost = False
    won = 0
    pending = 0
    for leg in legs:
        prior = leg.get("result", "pending")
        res = results.get(leg["match_id"])
        if prior == "void" or leg["match_id"] in void:
            r = "void"
        elif res is not None:
            r = leg_result(leg, res[0], res[1])
        else:
            r = prior
        settled.append({**leg, "result": r})
        if r == "pending":
            pending += 1
        elif r == "won":
            won += 1
        elif r == "lost":
            lost = True
    if lost:
        return "lost", settled, won
    if pending:
        return "pending", settled, won
    return ("won" if won else "void"), settled, won


def resettle_patch(
    slip: dict[str, Any],
    results: dict[int, tuple[int, int]],
    void: Collection[int] = (),
) -> dict[str, Any] | None:
    """The update a slip needs against ``results`` and ``void``, or None when nothing changed.

    Covers two cases. A pending slip reaching its verdict is the ordinary one. The second:
    a slip dies on its FIRST lost leg, so until 2026-09-14 its remaining legs stayed frozen
    at "pending" forever — the settle pass only ever looked at pending slips, and a lost slip
    was never read again. That left 132 legs across 52 of 102 settled slips showing "pending"
    on matches that had long finished, and `legs_won` undercounting the legs that did land.
    The public record is the product here, so those legs get resolved too.

    A published verdict is never rewritten. For a slip that has already settled, only the leg
    detail and ``legs_won`` are backfilled — status and settled_at stay exactly as published.
    (A settled slip can only be 'lost': 'won' requires every leg resolved, so it has no
    pending legs to backfill.)

    A slip that was still open when a leg went void also gets ``combined_odds`` and
    ``model_prob`` restated over the legs that were played: that is what it settles at. The
    published figures stay recoverable from the legs, which keep their own odds.
    """
    status, legs, won = settle_slip(slip["legs"], results, void)
    was = slip.get("status", "pending")
    if legs == slip["legs"] and (status == was or was != "pending"):
        return None
    patch: dict[str, Any] = {"legs": legs, "legs_won": won}
    if was == "pending":
        if status != "pending":
            patch["status"] = status
        if any(leg["result"] == "void" for leg in legs):
            patch["combined_odds"], patch["model_prob"] = live_terms(legs)
    return patch
