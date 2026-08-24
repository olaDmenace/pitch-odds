"""Daily Slips — accumulator slips built to a target combined bookmaker odds.

The honest version of the "5 odds daily" ask. Rules baked in, per the honesty contract:

- Legs are always the model's MOST LIKELY outcome for a match (its confident calls),
  never longshots juiced to inflate the combined odds.
- One leg per match — probabilities within a match are correlated, so mixing markets
  from the same fixture would make the slip probability a lie.
- The slip carries the model's probability of the WHOLE slip landing (product of leg
  probabilities; matches are independent), shown alongside the probability of it losing.
- Every slip is settled publicly, wins and losses alike.

Pure logic lives here (unit-tested); scripts/build_slips.py does the I/O.
"""

from __future__ import annotations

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

    out = []
    for market, pick, prob in (
        ("1x2", pick_1x2, probs_1x2[pick_1x2]),
        ("ou25", pick_ou, probs_ou[pick_ou]),
    ):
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


def build_slip(candidates: list[dict[str, Any]], target: int) -> dict[str, Any] | None:
    """Greedily assemble a slip reaching ``target`` combined odds from the most confident legs.

    Most-probable-first ordering keeps the slip honest: it is the model's best read of the
    day, not a longshot lottery ticket. One leg per match. Returns None when the day's
    slate can't reach the target within MAX_LEGS.
    """
    chosen: list[dict[str, Any]] = []
    used: set[int] = set()
    combined = 1.0
    prob = 1.0
    for c in sorted(candidates, key=lambda c: -c["model_p"]):
        if c["match_id"] in used:
            continue
        chosen.append(c)
        used.add(c["match_id"])
        combined *= c["book_odds"]
        prob *= c["model_p"]
        if combined >= target:
            return {
                "target_odds": target,
                "legs": chosen,
                "combined_odds": round(combined, 2),
                "model_prob": round(prob, 4),
            }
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
    total = home_goals + away_goals
    hit = total >= 3 if leg["pick"] == "over" else total <= 2
    return "won" if hit else "lost"


def settle_slip(
    legs: list[dict[str, Any]], results: dict[int, tuple[int, int]]
) -> tuple[str, list[dict[str, Any]], int]:
    """Settle a slip against finished results (match_id -> (home_goals, away_goals)).

    Returns (status, legs-with-results, legs_won). A single lost leg loses the slip
    immediately; the slip is 'won' only when every leg has won; otherwise it stays
    'pending' until all its matches finish.
    """
    settled = []
    lost = False
    won = 0
    pending = 0
    for leg in legs:
        res = results.get(leg["match_id"])
        if res is None:
            settled.append({**leg, "result": leg.get("result", "pending")})
            if settled[-1]["result"] == "pending":
                pending += 1
            elif settled[-1]["result"] == "won":
                won += 1
            else:
                lost = True
            continue
        r = leg_result(leg, res[0], res[1])
        settled.append({**leg, "result": r})
        if r == "won":
            won += 1
        else:
            lost = True
    if lost:
        return "lost", settled, won
    if pending == 0:
        return "won", settled, won
    return "pending", settled, won
