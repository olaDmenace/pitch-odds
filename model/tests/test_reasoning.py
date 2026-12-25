"""Reasoning layer: form/H2H helpers, prompt grounding, and text extraction (no network)."""

from __future__ import annotations

from types import SimpleNamespace

from pitchodds.reasoning.explain import FixtureFacts, build_user_prompt, explain
from pitchodds.reasoning.facts import form_from_matches, h2h_lines, outcome_char


def test_outcome_char_from_each_perspective():
    # Home team 57 beat away team 65 by 2-1.
    assert outcome_char(57, 57, 2, 1) == "W"
    assert outcome_char(65, 57, 2, 1) == "L"
    assert outcome_char(57, 57, 1, 1) == "D"
    assert outcome_char(65, 57, 1, 1) == "D"
    # Away team 65 won 0-2.
    assert outcome_char(65, 57, 0, 2) == "W"
    assert outcome_char(57, 57, 0, 2) == "L"


def test_form_from_matches_respects_order_and_limit():
    matches = [
        {"home_team_id": 57, "away_team_id": 65, "home_goals": 3, "away_goals": 0},  # W
        {"home_team_id": 10, "away_team_id": 57, "home_goals": 1, "away_goals": 1},  # D
        {"home_team_id": 57, "away_team_id": 99, "home_goals": 0, "away_goals": 2},  # L
        {"home_team_id": 57, "away_team_id": 12, "home_goals": 2, "away_goals": 1},  # W
        {"home_team_id": 14, "away_team_id": 57, "home_goals": 4, "away_goals": 0},  # L
        {
            "home_team_id": 57,
            "away_team_id": 15,
            "home_goals": 1,
            "away_goals": 0,
        },  # (beyond limit)
    ]
    assert form_from_matches(matches, 57, limit=5) == ["W", "D", "L", "W", "L"]


def test_h2h_lines_uses_names_and_limit():
    names = {57: "Arsenal", 65: "Man City"}
    matches = [
        {"home_team_id": 57, "away_team_id": 65, "home_goals": 2, "away_goals": 1},
        {"home_team_id": 65, "away_team_id": 57, "home_goals": 0, "away_goals": 0},
    ]
    assert h2h_lines(matches, names, limit=1) == ["Arsenal 2-1 Man City"]


def _facts() -> FixtureFacts:
    return FixtureFacts(
        competition="Premier League",
        home_team="Arsenal",
        away_team="Man City",
        lambda_home=1.8,
        lambda_away=1.3,
        p_home=0.48,
        p_draw=0.27,
        p_away=0.25,
        p_over_25=0.62,
        p_btts_yes=0.58,
        home_form=["W", "W", "D", "L", "W"],
        away_form=["W", "D", "W", "W", "L"],
        h2h=["Arsenal 1-0 Man City", "Man City 2-2 Arsenal"],
    )


def test_build_user_prompt_contains_only_supplied_facts():
    prompt = build_user_prompt(_facts())
    # Teams, competition, and the model's percentages are present and grounded.
    assert "Arsenal" in prompt and "Man City" in prompt
    assert "home 48%" in prompt and "draw 27%" in prompt and "away 25%" in prompt
    assert "Over 2.5 goals: 62%" in prompt
    assert "Both teams to score: 58%" in prompt
    assert "W W D L W" in prompt  # home form rendered
    assert "Arsenal 1-0 Man City" in prompt  # h2h rendered


def test_build_user_prompt_handles_missing_form_and_h2h():
    facts = FixtureFacts(
        competition="Championship",
        home_team="Promoted FC",
        away_team="Newcomer FC",
        lambda_home=1.2,
        lambda_away=1.1,
        p_home=0.36,
        p_draw=0.30,
        p_away=0.34,
        p_over_25=0.5,
        p_btts_yes=0.5,
        home_form=[],
        away_form=[],
        h2h=[],
    )
    prompt = build_user_prompt(facts)
    assert "no recent matches" in prompt
    assert "none on record" in prompt


class _FakeMessages:
    def __init__(self, blocks):
        self._blocks = blocks
        self.captured: dict = {}

    def create(self, **kwargs):
        self.captured = kwargs
        return SimpleNamespace(content=self._blocks)


class _FakeClient:
    def __init__(self, blocks):
        self.messages = _FakeMessages(blocks)


def test_explain_extracts_and_strips_text_blocks():
    blocks = [
        SimpleNamespace(type="text", text="Arsenal are favoured at 48%. "),
        SimpleNamespace(type="text", text="A high-scoring game looks likely.  "),
    ]
    client = _FakeClient(blocks)
    out = explain(client, _facts())
    assert out == "Arsenal are favoured at 48%. A high-scoring game looks likely."
    # Hard rules are sent as the system prompt, and low temperature is used.
    assert "never invent" in client.messages.captured["system"].lower()
    assert client.messages.captured["temperature"] == 0.55
    assert client.messages.captured["model"] == "claude-haiku-4-5"


def test_explain_ignores_non_text_blocks():
    blocks = [
        SimpleNamespace(type="thinking", thinking="..."),
        SimpleNamespace(type="text", text="Evenly balanced."),
    ]
    out = explain(_FakeClient(blocks), _facts())
    assert out == "Evenly balanced."


class _ApiError(Exception):
    def __init__(self, message: str, status_code: int) -> None:
        super().__init__(message)
        self.status_code = status_code


def test_an_empty_balance_is_an_account_failure_not_a_fixture_failure():
    from pitchodds.reasoning.explain import account_failure

    exc = _ApiError(
        "Error code: 400 - {'type': 'error', 'error': {'type': 'invalid_request_error', "
        "'message': 'Your credit balance is too low to access the Anthropic API.'}}",
        400,
    )
    assert account_failure(exc) == "credit"


def test_a_rejected_key_is_an_account_failure():
    from pitchodds.reasoning.explain import account_failure

    assert account_failure(_ApiError("invalid x-api-key", 401)) == "auth"
    assert account_failure(_ApiError("forbidden", 403)) == "auth"


def test_ordinary_errors_do_not_stop_the_batch():
    from pitchodds.reasoning.explain import account_failure

    assert account_failure(_ApiError("rate limited", 429)) is None
    assert account_failure(_ApiError("max_tokens: must be positive", 400)) is None
    assert account_failure(TimeoutError("read timed out")) is None
