"""Bracket templates: registry/shape guard, slot resolution, and projection."""

from __future__ import annotations

from collections import Counter

from pitchodds.model.brackets import (
    TEMPLATES,
    BracketTemplate,
    GroupSlot,
    ThirdSlot,
    build_bracket_order,
    get_template,
    normalize_group,
    project_bracket,
)

# A tiny two-group template: tie 1 = 1A v 2B, tie 2 = 1B v 2A (knockout_slots=4, no thirds).
_SMALL = BracketTemplate(
    "TEST",
    2,
    ((GroupSlot("A", 1), GroupSlot("B", 2)), (GroupSlot("B", 1), GroupSlot("A", 2))),
)


def test_normalize_group():
    assert normalize_group("GROUP_A") == "A"
    assert normalize_group("Group A") == "A"
    assert normalize_group("A") == "A"


def test_template_derived_dims():
    assert _SMALL.knockout_slots == 4
    assert _SMALL.third_slots == 0


def test_get_template_shape_guard():
    wc = get_template("WC", n_groups=12, knockout_slots=32, thirds_needed=8)
    assert wc is not None and wc.competition_code == "WC"
    # Wrong shape or unknown / missing code -> no template (caller falls back).
    assert get_template("WC", n_groups=8, knockout_slots=32, thirds_needed=8) is None
    assert get_template("WC", n_groups=12, knockout_slots=16, thirds_needed=0) is None
    assert get_template("ZZ", n_groups=12, knockout_slots=32, thirds_needed=8) is None
    assert get_template(None, n_groups=12, knockout_slots=32, thirds_needed=8) is None


def test_world_cup_template_is_structurally_complete():
    """Every group A-L appears once as a winner and once as a runner-up, and the eight third
    slots are ranked 1-8 with no gaps — i.e. the transcription dropped or duplicated nothing."""
    wc = TEMPLATES["WC"]
    assert len(wc.first_round) == 16
    assert wc.knockout_slots == 32
    assert wc.third_slots == 8

    slots = [s for tie in wc.first_round for s in tie]
    group_positions = Counter((s.group, s.position) for s in slots if isinstance(s, GroupSlot))
    for letter in "ABCDEFGHIJKL":
        assert group_positions[(letter, 1)] == 1, f"group {letter} winner slot"
        assert group_positions[(letter, 2)] == 1, f"group {letter} runner-up slot"

    third_ranks = sorted(s.rank for s in slots if isinstance(s, ThirdSlot))
    assert third_ranks == list(range(1, 9))


def test_build_bracket_order_resolves_slots_deterministically():
    finishers = {"A": [10, 11, 12], "B": [20, 21, 22]}
    order = build_bracket_order(_SMALL, finishers, thirds=[])
    # 1A=10, 2B=21, 1B=20, 2A=11
    assert order == [10, 21, 20, 11]


def test_build_bracket_order_fills_third_slots_by_rank():
    tmpl = BracketTemplate(
        "T3", 2, ((GroupSlot("A", 1), ThirdSlot(1)), (GroupSlot("B", 1), ThirdSlot(2)))
    )
    finishers = {"A": [1, 2], "B": [3, 4]}
    order = build_bracket_order(tmpl, finishers, thirds=[99, 98])
    assert order == [1, 99, 3, 98]


def test_project_bracket_picks_marginal_favourites():
    probs = {
        10: {"p_advance": 0.9},
        11: {"p_advance": 0.5},
        12: {"p_advance": 0.1},
        20: {"p_advance": 0.8},
        21: {"p_advance": 0.6},
        22: {"p_advance": 0.2},
    }
    members = {"A": [10, 11, 12], "B": [20, 21, 22]}
    ties = project_bracket(_SMALL, probs, members, thirds_needed=0)
    (a0, b0), (a1, b1) = ties
    assert (a0.label, a0.team_id) == ("1A", 10)
    assert (b0.label, b0.team_id) == ("2B", 21)
    assert (a1.label, a1.team_id) == ("1B", 20)
    assert (b1.label, b1.team_id) == ("2A", 11)
