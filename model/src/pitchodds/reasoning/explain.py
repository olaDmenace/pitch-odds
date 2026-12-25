"""Claude reasoning layer (HANDOVER.md §8).

For each fixture we hand Claude ONLY the model's own computed numbers (1X2 / O/U 2.5 / BTTS
probabilities, expected goals λ/μ, both teams' last-5 form, and head-to-head) and ask for a
short, grounded explanation. The LLM interprets the numbers; it must never invent stats or
alter the probabilities — those rules live in the system prompt and are the whole point of
this layer. Model is Haiku for cost (HANDOVER's explicit choice), low temperature, small
max_tokens.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Protocol

# Haiku for cost, per HANDOVER §8. Exact, un-suffixed model id (verified against the
# current Claude model catalog). Upgrade to claude-sonnet-4-6 only if quality demands.
MODEL = "claude-haiku-4-5"
MAX_TOKENS = 300
TEMPERATURE = 0.55  # a little looser so phrasing varies; the numbers are pinned by the rules

# Rotating narrative angles so similar probabilities don't all read like the same sentence.
# Deterministic per fixture (match_id % len) — a reused explanation stays coherent with its
# original angle, and neighbouring fixtures on the same page get different openings.
ANGLES = (
    "Lead with what the recent form says about each side, then land on the probabilities.",
    "Lead with the expected-goals picture (tight/open game), then the win probabilities.",
    "Lead with the draw risk and how close the sides are, then who edges it and why.",
    "Lead with the head-to-head history if any is given, then the model's current read.",
    "Lead with the away side's chances first, then the home side's counter-case.",
    "Lead with the goals markets (over/under, both teams to score), then the result.",
)

SYSTEM_PROMPT = (
    "You are a football analyst writing a brief, factual explanation of a pre-match "
    "statistical model's output. Strict rules:\n"
    "- Explain ONLY the numbers and form provided in the message. Never invent stats, "
    "scorelines, injuries, transfers, or news, and never cite anything not given to you.\n"
    "- The probabilities come from the model. Interpret them; never change, recompute, or "
    "contradict them.\n"
    "- Give no betting, staking, or tipping advice. Never tell anyone to place a bet.\n"
    "- Write 2 to 4 plain sentences. Refer to the actual probabilities and form.\n"
    "- Voice: write as PitchOdds — say 'PitchOdds gives', 'our read', 'we make it'. Never "
    "say 'the model' or 'the algorithm'; the brand IS the model.\n"
    "- If the numbers are too close or uninformative to say anything specific, give a single "
    "neutral sentence saying the match looks evenly balanced.\n"
    "- Vary your sentence structure and vocabulary; do not fall into a template. Follow the "
    "angle instruction in the message for how to open."
)


class _MessagesClient(Protocol):
    """Minimal structural type for the bit of the Anthropic client we use (eases testing)."""

    @property
    def messages(self) -> Any: ...


@dataclass(frozen=True)
class FixtureFacts:
    """Everything — and only what — the reasoning prompt is allowed to mention."""

    competition: str
    home_team: str
    away_team: str
    lambda_home: float
    lambda_away: float
    p_home: float
    p_draw: float
    p_away: float
    p_over_25: float
    p_btts_yes: float
    home_form: Sequence[str]  # last 5, most-recent-first, e.g. ["W", "D", "L", "W", "W"]
    away_form: Sequence[str]
    h2h: Sequence[str]  # recent meetings as plain strings, most-recent-first


def _pct(p: float) -> str:
    return f"{round(100 * p)}%"


def build_user_prompt(facts: FixtureFacts, angle: str | None = None) -> str:
    """Render the facts as a compact, unambiguous block. Pure — no I/O, fully testable."""
    home_form = " ".join(facts.home_form) if facts.home_form else "no recent matches"
    away_form = " ".join(facts.away_form) if facts.away_form else "no recent matches"
    h2h = "\n".join(f"  - {line}" for line in facts.h2h) if facts.h2h else "  - none on record"
    return (
        f"Competition: {facts.competition}\n"
        f"Fixture: {facts.home_team} (home) vs {facts.away_team} (away)\n\n"
        f"Model probabilities:\n"
        f"  1X2: home {_pct(facts.p_home)}, draw {_pct(facts.p_draw)}, "
        f"away {_pct(facts.p_away)}\n"
        f"  Over 2.5 goals: {_pct(facts.p_over_25)} (under {_pct(1 - facts.p_over_25)})\n"
        f"  Both teams to score: {_pct(facts.p_btts_yes)} "
        f"(no {_pct(1 - facts.p_btts_yes)})\n"
        f"  Expected goals: {facts.home_team} {facts.lambda_home:.2f}, "
        f"{facts.away_team} {facts.lambda_away:.2f}\n\n"
        f"Recent form (last 5, most recent first):\n"
        f"  {facts.home_team}: {home_form}\n"
        f"  {facts.away_team}: {away_form}\n\n"
        f"Head-to-head (most recent first):\n{h2h}\n\n"
        f"Write the explanation now."
    )


@dataclass(frozen=True)
class Reasoning:
    text: str
    input_tokens: int
    output_tokens: int


def generate(
    client: _MessagesClient,
    facts: FixtureFacts,
    *,
    model: str = MODEL,
    max_tokens: int = MAX_TOKENS,
    temperature: float = TEMPERATURE,
    angle: str | None = None,
) -> Reasoning:
    """Call Claude for a grounded explanation of ``facts``; return text + token usage."""
    message = client.messages.create(
        model=model,
        max_tokens=max_tokens,
        temperature=temperature,
        system=SYSTEM_PROMPT,
        messages=[{"role": "user", "content": build_user_prompt(facts, angle)}],
    )
    text = "".join(block.text for block in message.content if block.type == "text").strip()
    usage = getattr(message, "usage", None)
    return Reasoning(
        text=text,
        input_tokens=getattr(usage, "input_tokens", 0) or 0,
        output_tokens=getattr(usage, "output_tokens", 0) or 0,
    )


def account_failure(exc: BaseException) -> str | None:
    """Is this error about the Anthropic ACCOUNT rather than one fixture?

    Returns ``"credit"`` when the balance is empty, ``"auth"`` when the key is rejected, and
    ``None`` for everything else (a network blip, a rate limit, one bad request). An account
    error fails every call the same way, so the job stops asking instead of repeating it for
    each of ~950 fixtures, twice a day, as it did through December 2026. Duck-typed on
    ``status_code`` so it needs no SDK import and tests need no real client.
    """
    status = getattr(exc, "status_code", None)
    text = str(exc).lower()
    if "credit balance" in text:
        return "credit"
    if status in (401, 403):
        return "auth"
    return None


def explain(client: _MessagesClient, facts: FixtureFacts, **kwargs: Any) -> str:
    """Convenience wrapper returning just the grounded explanation text."""
    return generate(client, facts, **kwargs).text
