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
    order_thirds,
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


def test_get_template_euros():
    assert get_template("EC", n_groups=6, knockout_slots=16, thirds_needed=4) is not None
    assert get_template("EC", n_groups=8, knockout_slots=16, thirds_needed=4) is None


def test_euros_template_is_structurally_complete():
    """Groups A-F each appear once as winner and once as runner-up; four third slots ranked 1-4;
    and the 15-row allocation table is valid — every row a permutation of its qualifying groups
    that never sends a third to its own group's winner (slots face B, F, E, C)."""
    ec = TEMPLATES["EC"]
    assert len(ec.first_round) == 8
    assert ec.knockout_slots == 16
    assert ec.third_slots == 4

    slots = [s for tie in ec.first_round for s in tie]
    group_positions = Counter((s.group, s.position) for s in slots if isinstance(s, GroupSlot))
    for letter in "ABCDEF":
        assert group_positions[(letter, 1)] == 1
        assert group_positions[(letter, 2)] == 1
    assert sorted(s.rank for s in slots if isinstance(s, ThirdSlot)) == [1, 2, 3, 4]

    faces = ["B", "F", "E", "C"]  # the group each ThirdSlot rank 1-4 plays
    assert ec.thirds_combinations is not None
    assert len(ec.thirds_combinations) == 15  # C(6, 4)
    for key, assignment in ec.thirds_combinations.items():
        assert len(assignment) == 4
        assert set(assignment) == set(key)  # a permutation of the qualifying groups
        for face, group in zip(faces, assignment, strict=True):
            assert group != face  # never a third against its own group's winner


def test_order_thirds_uses_exact_table_then_ranked_fill():
    ec = TEMPLATES["EC"]
    by_group = {"A": 10, "B": 20, "C": 30, "D": 40}
    # {A,B,C,D} -> (A, C, B, D) -> teams [10, 30, 20, 40]; key is a set so arg order is irrelevant.
    assert order_thirds(ec, ["A", "B", "C", "D"], by_group) == [10, 30, 20, 40]
    assert order_thirds(ec, ["D", "C", "B", "A"], by_group) == [10, 30, 20, 40]
    # A template with no table ranked-fills in the given (best-first) order.
    wc = TEMPLATES["WC"]
    assert order_thirds(wc, ["B", "A", "C"], {"A": 1, "B": 2, "C": 3}) == [2, 1, 3]


def test_ranked_fill_guard_never_seats_third_against_own_group():
    # Naive ranked-fill would put both thirds against their own group's winner; the guard swaps.
    tmpl = BracketTemplate(
        "G2", 2, ((GroupSlot("A", 1), ThirdSlot(1)), (GroupSlot("B", 1), ThirdSlot(2)))
    )
    assert order_thirds(tmpl, ["A", "B"], {"A": 10, "B": 20}) == [20, 10]


def test_wc_guard_holds_when_every_third_is_from_a_faced_group():
    wc = TEMPLATES["WC"]
    faced = wc.third_slot_faced  # rank -> group whose winner that slot plays
    groups = ["E", "I", "D", "G", "A", "L", "B", "K"]  # every qualifying third from a faced group
    by_group = {g: 100 + i for i, g in enumerate(groups)}
    team_to_group = {v: k for k, v in by_group.items()}
    ordered = order_thirds(wc, groups, by_group)
    assert len(ordered) == 8 and set(ordered) == set(by_group.values())  # a permutation
    for rank, team in enumerate(ordered, start=1):
        assert team_to_group[team] != faced[rank]  # never its own group's winner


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
