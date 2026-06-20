"""Monte Carlo tournament simulator: tie resolution + end-to-end invariants."""

from __future__ import annotations

import math

from pitchodds.model.brackets import TEMPLATES, BracketTemplate, GroupSlot
from pitchodds.model.dixon_coles import DixonColesModel
from pitchodds.model.tournament import advance_prob, simulate_tournament

# Template matching the _tournament() fixture: 2 groups of 4, knockout = semis (4 slots), no
# thirds. Tie 1 = 1A v 2B, tie 2 = 1B v 2A — so the two group winners sit on opposite halves.
_TEST_TEMPLATE = BracketTemplate(
    "TEST",
    2,
    ((GroupSlot("A", 1), GroupSlot("B", 2)), (GroupSlot("B", 1), GroupSlot("A", 2))),
)


def test_advance_prob_resolves_draws_by_strength():
    assert advance_prob(0.5, 0.0, 0.5) == 0.5
    assert advance_prob(1.0, 0.0, 0.0) == 1.0
    assert advance_prob(0.0, 0.0, 0.0) == 0.5  # degenerate -> coin flip
    # 0.6 win + 0.2 draw split 0.6/0.8 toward home = 0.6 + 0.15
    assert math.isclose(advance_prob(0.6, 0.2, 0.2), 0.75)
    # stronger side takes more of the draw mass
    assert advance_prob(0.6, 0.3, 0.1) > advance_prob(0.1, 0.3, 0.6)


def _model() -> DixonColesModel:
    # Team 1 is dominant (high attack, strong defense); team 8 is weakest.
    attack = {1: 1.5, 2: 0.3, 3: 0.0, 4: -0.4, 5: 0.4, 6: 0.1, 7: -0.2, 8: -0.7}
    defense = {1: -0.5, 2: 0.0, 3: 0.0, 4: 0.2, 5: -0.1, 6: 0.0, 7: 0.1, 8: 0.5}
    return DixonColesModel(
        team_ids=list(range(1, 9)),
        attack=attack,
        defense=defense,
        home_adv=0.2,
        rho=-0.05,
        xi=0.0018,
    )


def _tournament() -> list[dict]:
    # Two groups of four; knockout = semi-finals (4 slots) + final.
    def g(group, h, a):
        return {
            "stage": "GROUP_STAGE",
            "group_name": group,
            "home_team_id": h,
            "away_team_id": a,
            "status": "SCHEDULED",
            "home_goals": None,
            "away_goals": None,
        }

    def ko(stage):
        return {
            "stage": stage,
            "group_name": None,
            "home_team_id": None,
            "away_team_id": None,
            "status": "TIMED",
            "home_goals": None,
            "away_goals": None,
        }

    a_pairs = [(1, 2), (3, 4), (1, 3), (2, 4), (1, 4), (2, 3)]
    b_pairs = [(5, 6), (7, 8), (5, 7), (6, 8), (5, 8), (6, 7)]
    matches = [g("A", h, a) for h, a in a_pairs] + [g("B", h, a) for h, a in b_pairs]
    matches += [ko("SEMI_FINALS"), ko("SEMI_FINALS"), ko("FINAL")]
    return matches


def test_simulate_tournament_invariants_and_ordering():
    out = simulate_tournament(_tournament(), _model(), n_sims=4000, seed=7)

    assert set(out) == set(range(1, 9))
    for p in out.values():
        for key in ("p_advance", "p_final", "p_winner"):
            assert 0.0 <= p[key] <= 1.0
        # champion ⊆ finalist ⊆ qualifier
        assert p["p_winner"] <= p["p_final"] + 1e-9
        assert p["p_final"] <= p["p_advance"] + 1e-9

    # exactly one champion, two finalists, four qualifiers per simulation
    assert math.isclose(sum(p["p_winner"] for p in out.values()), 1.0, abs_tol=1e-9)
    assert math.isclose(sum(p["p_final"] for p in out.values()), 2.0, abs_tol=1e-9)
    assert math.isclose(sum(p["p_advance"] for p in out.values()), 4.0, abs_tol=1e-9)

    # the dominant team wins the most, the weakest the least
    assert out[1]["p_winner"] == max(p["p_winner"] for p in out.values())
    assert out[1]["p_winner"] > out[8]["p_winner"]


def test_simulate_tournament_is_deterministic_with_seed():
    a = simulate_tournament(_tournament(), _model(), n_sims=500, seed=3)
    b = simulate_tournament(_tournament(), _model(), n_sims=500, seed=3)
    assert a == b


def test_templated_draw_is_valid_and_deterministic():
    a = simulate_tournament(_tournament(), _model(), n_sims=500, seed=3, template=_TEST_TEMPLATE)
    b = simulate_tournament(_tournament(), _model(), n_sims=500, seed=3, template=_TEST_TEMPLATE)
    assert a == b
    assert set(a) == set(range(1, 9))
    assert math.isclose(sum(p["p_winner"] for p in a.values()), 1.0, abs_tol=1e-9)
    assert a[1]["p_winner"] == max(p["p_winner"] for p in a.values())


def test_template_gives_dominant_team_its_seeded_path():
    # Under the template the dominant team (1, group A winner) meets group B's RUNNER-UP in the
    # semi; a random draw can instead pit it against B's winner. So a seeded path should not lower
    # its title odds versus the random average.
    seeded = simulate_tournament(
        _tournament(), _model(), n_sims=4000, seed=11, template=_TEST_TEMPLATE
    )
    random_draw = simulate_tournament(_tournament(), _model(), n_sims=4000, seed=11)
    assert seeded[1]["p_winner"] >= random_draw[1]["p_winner"] - 0.02


def _euro_model() -> DixonColesModel:
    # 24 teams (1..24) with gently descending attack strength; team 1 strongest.
    attack = {tid: (24 - tid) * 0.06 for tid in range(1, 25)}
    defense = {tid: (tid - 12) * 0.02 for tid in range(1, 25)}
    return DixonColesModel(
        team_ids=list(range(1, 25)),
        attack=attack,
        defense=defense,
        home_adv=0.2,
        rho=-0.05,
        xi=0.0018,
    )


def _euro_tournament() -> list[dict]:
    # Six groups of four (24 teams) + Round of 16 (16 slots), QFs, SFs — the Euro 2024 shape.
    rr = [(0, 1), (2, 3), (0, 2), (1, 3), (0, 3), (1, 2)]  # round-robin pairings by index
    matches: list[dict] = []
    for gi in range(6):
        name = chr(ord("A") + gi)
        teams = [4 * gi + 1, 4 * gi + 2, 4 * gi + 3, 4 * gi + 4]
        for i, j in rr:
            matches.append(
                {
                    "stage": "GROUP_STAGE",
                    "group_name": f"GROUP_{name}",
                    "home_team_id": teams[i],
                    "away_team_id": teams[j],
                    "status": "SCHEDULED",
                    "home_goals": None,
                    "away_goals": None,
                }
            )
    for stage, count in (("LAST_16", 8), ("QUARTER_FINALS", 4), ("SEMI_FINALS", 2), ("FINAL", 1)):
        for _ in range(count):
            matches.append(
                {
                    "stage": stage,
                    "group_name": None,
                    "home_team_id": None,
                    "away_team_id": None,
                    "status": "TIMED",
                    "home_goals": None,
                    "away_goals": None,
                }
            )
    return matches


def test_euros_template_runs_end_to_end_with_thirds_table():
    # Exercises the Euros template's exact best-thirds table through the full simulator.
    out = simulate_tournament(
        _euro_tournament(), _euro_model(), n_sims=400, seed=2, template=TEMPLATES["EC"]
    )
    assert set(out) == set(range(1, 25))
    assert math.isclose(sum(p["p_winner"] for p in out.values()), 1.0, abs_tol=1e-9)
    assert math.isclose(sum(p["p_advance"] for p in out.values()), 16.0, abs_tol=1e-9)  # 16 qualify
    assert out[1]["p_winner"] == max(p["p_winner"] for p in out.values())  # strongest wins most


def test_mismatched_template_falls_back_to_random_draw():
    # Wrong shape -> the guard rejects the template and behaviour is byte-for-byte the random draw.
    wrong_shape = BracketTemplate("X", 5, ((GroupSlot("A", 1), GroupSlot("B", 2)),))
    fallback = simulate_tournament(
        _tournament(), _model(), n_sims=300, seed=5, template=wrong_shape
    )
    random_draw = simulate_tournament(_tournament(), _model(), n_sims=300, seed=5)
    assert fallback == random_draw
