"""Static, per-tournament knockout bracket templates (see the bracket-templates design spec).

football-data.org's free tier does not wire the knockout bracket (knockout fixtures carry TBD
teams), so by default the simulator draws the bracket at random among the qualifiers. The
knockout *template* is, however, fixed and public before a tournament starts — only the teams
filling each slot are unknown, and those we already simulate. Encoding that template lets the
simulator place each group finisher into its real bracket position so that title / finalist
odds reflect the actual path, not a random pairing.

The simulator's knockout loop already walks a fixed single-elimination tree (it pairs adjacent
entries, then adjacent winners, …). So a template only needs to specify the FIRST knockout
round as an ordered list of ties — flattening it in order yields the initial bracket array,
and the existing tree does the rest.

Best-thirds handling: where the official allocation table is encoded (``thirds_combinations``,
e.g. the Euros' 15 scenarios) thirds are placed exactly. Otherwise — currently the 48-team World
Cup, whose table has 495 scenarios — we ranked-fill the third slots with the globally best
qualifying thirds, *guarded* so a third is never seated against its own group's winner (an
impossible pairing). The top-two pairings (the bulk of the structure) are exact; the only
remaining approximation is which legal slot each third lands in, which the encoded table pins
down precisely.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class GroupSlot:
    """A first-round bracket position filled by a group finisher."""

    group: str  # normalised group letter: "A", "B", …
    position: int  # 1 = winner, 2 = runner-up


@dataclass(frozen=True)
class ThirdSlot:
    """A first-round position filled by a qualifying best-third-placed team (ranked-fill)."""

    rank: int  # 1 = best qualifying third, 2 = second-best, …


SlotRef = GroupSlot | ThirdSlot


@dataclass(frozen=True)
class BracketTemplate:
    competition_code: str
    n_groups: int
    # First knockout round as ORDERED ties; flattening yields the initial bracket array.
    first_round: tuple[tuple[SlotRef, SlotRef], ...]
    # Exact best-thirds allocation: maps the set of qualifying third-placed group letters to the
    # group whose third fills each ThirdSlot, in rank order (index 0 -> rank 1, …). When the
    # qualifying set isn't found (or this is None), the simulator ranked-fills instead.
    thirds_combinations: dict[frozenset[str], tuple[str, ...]] | None = None

    @property
    def knockout_slots(self) -> int:
        return 2 * len(self.first_round)

    @property
    def third_slots(self) -> int:
        return sum(isinstance(s, ThirdSlot) for tie in self.first_round for s in tie)

    @property
    def third_slot_faced(self) -> dict[int, str]:
        """ThirdSlot rank -> the group whose winner it plays. Lets ranked-fill forbid seating a
        third against its own group's winner (an impossible pairing the real tables also forbid).
        Slots not paired with a group winner are omitted (no constraint)."""
        faced: dict[int, str] = {}
        for a, b in self.first_round:
            if isinstance(a, ThirdSlot) and isinstance(b, GroupSlot):
                faced[a.rank] = b.group
            elif isinstance(b, ThirdSlot) and isinstance(a, GroupSlot):
                faced[b.rank] = a.group
        return faced


def normalize_group(name: str) -> str:
    """'GROUP_A' / 'Group A' / 'A' -> 'A'."""
    return name.strip().upper().replace("GROUP", "").strip(" _")


def slot_label(ref: SlotRef) -> str:
    """Human-readable slot label, e.g. '1A', '2B', '3rd'."""
    if isinstance(ref, GroupSlot):
        return f"{ref.position}{ref.group}"
    return "3rd"


def _world_cup_2026() -> BracketTemplate:
    """2026 World Cup (football-data code 'WC'): 12 groups, 32-team Round of 32.

    Round-of-32 ties ordered so adjacent ties feed the same Round-of-16 match, transcribed from
    FIFA's published bracket wiring (R32 matches 73-88 -> R16 matches 89-96):
        M89=W73+W75  M90=W74+W77  M91=W76+W78  M92=W79+W80
        M93=W83+W84  M94=W81+W82  M95=W86+W88  M96=W85+W87
    The eight 3rd-place slots use guarded ranked-fill (see module docstring).
    """
    g = GroupSlot
    t = ThirdSlot
    first_round = (
        (g("A", 2), g("B", 2)),  # M73: 2A v 2B
        (g("F", 1), g("C", 2)),  # M75: 1F v 2C
        (g("E", 1), t(1)),  # M74: 1E v 3rd
        (g("I", 1), t(2)),  # M77: 1I v 3rd
        (g("K", 2), g("L", 2)),  # M83: 2K v 2L
        (g("H", 1), g("J", 2)),  # M84: 1H v 2J
        (g("D", 1), t(3)),  # M81: 1D v 3rd
        (g("G", 1), t(4)),  # M82: 1G v 3rd
        (g("C", 1), g("F", 2)),  # M76: 1C v 2F
        (g("E", 2), g("I", 2)),  # M78: 2E v 2I
        (g("A", 1), t(5)),  # M79: 1A v 3rd
        (g("L", 1), t(6)),  # M80: 1L v 3rd
        (g("J", 1), g("H", 2)),  # M86: 1J v 2H
        (g("D", 2), g("G", 2)),  # M88: 2D v 2G
        (g("B", 1), t(7)),  # M85: 1B v 3rd
        (g("K", 1), t(8)),  # M87: 1K v 3rd
    )
    return BracketTemplate("WC", 12, first_round)


def _euro() -> BracketTemplate:
    """UEFA European Championship (football-data code 'EC'): 24 teams, 6 groups, Round of 16.

    R16 ties ordered so adjacent ties feed the same quarter-final (UEFA's fixed bracket: the
    eight R16 winners pair 1+2, 3+4, 5+6, 7+8 into the four QFs). The four third-place slots
    face the winners of groups B, F, E and C and are allocated exactly via the official UEFA
    third-placed combination table (15 scenarios, one per set of four qualifying thirds).
    """
    g = GroupSlot
    t = ThirdSlot
    first_round = (
        (g("B", 1), t(1)),  # 1B v 3rd  (T1 faces group B)
        (g("A", 1), g("C", 2)),  # 1A v 2C
        (g("F", 1), t(2)),  # 1F v 3rd  (T2 faces group F)
        (g("D", 2), g("E", 2)),  # 2D v 2E
        (g("E", 1), t(3)),  # 1E v 3rd  (T3 faces group E)
        (g("D", 1), g("F", 2)),  # 1D v 2F
        (g("C", 1), t(4)),  # 1C v 3rd  (T4 faces group C)
        (g("A", 2), g("B", 2)),  # 2A v 2B
    )
    # Official UEFA allocation, reordered to (T1=1B's, T2=1F's, T3=1E's, T4=1C's third). Verified:
    # every row is a permutation of its four groups and never sends a third to its own group's slot.
    combos: dict[frozenset[str], tuple[str, ...]] = {
        frozenset("ABCD"): ("A", "C", "B", "D"),
        frozenset("ABCE"): ("A", "C", "B", "E"),
        frozenset("ABCF"): ("A", "C", "B", "F"),
        frozenset("ABDE"): ("D", "B", "A", "E"),
        frozenset("ABDF"): ("D", "B", "A", "F"),
        frozenset("ABEF"): ("E", "A", "B", "F"),
        frozenset("ACDE"): ("E", "A", "C", "D"),
        frozenset("ACDF"): ("F", "A", "C", "D"),
        frozenset("ACEF"): ("E", "A", "C", "F"),
        frozenset("ADEF"): ("E", "A", "D", "F"),
        frozenset("BCDE"): ("E", "C", "B", "D"),
        frozenset("BCDF"): ("F", "B", "C", "D"),
        frozenset("BCEF"): ("F", "B", "C", "E"),
        frozenset("BDEF"): ("F", "B", "D", "E"),
        frozenset("CDEF"): ("F", "C", "D", "E"),
    }
    return BracketTemplate("EC", 6, first_round, combos)


# Registry keyed by football-data competition code. A missing code -> random-draw fallback.
TEMPLATES: dict[str, BracketTemplate] = {"WC": _world_cup_2026(), "EC": _euro()}


def get_template(
    competition_code: str | None, *, n_groups: int, knockout_slots: int, thirds_needed: int
) -> BracketTemplate | None:
    """Return the template iff one exists AND its shape matches this tournament instance.

    Shape must match exactly (group count, knockout size, number of third slots), otherwise we
    return None and the caller falls back to the random draw — so a format change can never
    silently apply a stale template.
    """
    if not competition_code:
        return None
    tmpl = TEMPLATES.get(competition_code)
    if tmpl is None:
        return None
    if (
        tmpl.n_groups != n_groups
        or tmpl.knockout_slots != knockout_slots
        or tmpl.third_slots != thirds_needed
    ):
        return None
    return tmpl


def _assign_avoiding(groups: list[str], faced: list[str | None]) -> list[str]:
    """Assign ranked ``groups`` (best-first) to slots so slot i never gets group ``faced[i]``,
    preferring the best group in the earliest legal slot. Returns groups in slot order; falls
    back to the raw ranked order only if no legal arrangement exists (shouldn't for real draws)."""
    n = len(faced)
    result: list[str | None] = [None] * n
    used = [False] * len(groups)

    def solve(slot: int) -> bool:
        if slot == n:
            return True
        for i, g in enumerate(groups):
            if not used[i] and g != faced[slot]:
                used[i] = True
                result[slot] = g
                if solve(slot + 1):
                    return True
                used[i] = False
                result[slot] = None
        return False

    if solve(0):
        return [g for g in result if g is not None]
    return list(groups)


def order_thirds(
    template: BracketTemplate,
    qualifying_groups: list[str],
    thirds_by_group: dict[str, int],
) -> list[int]:
    """Order the qualifying third-placed teams into ThirdSlot rank order (index 0 = rank 1).

    Uses the template's exact combination table when the qualifying set is present; otherwise
    ranked-fills in the supplied ``qualifying_groups`` order (best-first), but guarded so no third
    is ever seated against its own group's winner.
    """
    combo = (
        template.thirds_combinations.get(frozenset(qualifying_groups))
        if template.thirds_combinations
        else None
    )
    if combo is not None and all(g in thirds_by_group for g in combo):
        return [thirds_by_group[g] for g in combo]

    faced = template.third_slot_faced
    faced_by_slot = [faced.get(rank) for rank in range(1, len(qualifying_groups) + 1)]
    assigned = _assign_avoiding(qualifying_groups, faced_by_slot)
    return [thirds_by_group[g] for g in assigned]


def _resolve(ref: SlotRef, finishers: dict[str, list[int]], thirds: list[int]) -> int | None:
    if isinstance(ref, GroupSlot):
        ranked = finishers.get(ref.group, [])
        return ranked[ref.position - 1] if len(ranked) >= ref.position else None
    return thirds[ref.rank - 1] if len(thirds) >= ref.rank else None


def build_bracket_order(
    template: BracketTemplate, finishers: dict[str, list[int]], thirds: list[int]
) -> list[int]:
    """Resolve the template to the ordered initial bracket array for ONE simulation.

    ``finishers`` maps a normalised group letter to that sim's ranked team ids; ``thirds`` is the
    sim's qualifying third-placed teams, best-ranked first. Returns the flattened slot order the
    simulator's knockout tree consumes.
    """
    order: list[int] = []
    for slot_a, slot_b in template.first_round:
        a = _resolve(slot_a, finishers, thirds)
        b = _resolve(slot_b, finishers, thirds)
        if a is None or b is None:  # shape mismatch slipped through — caller should have guarded
            raise ValueError("bracket template could not be fully resolved")
        order.append(a)
        order.append(b)
    return order


@dataclass(frozen=True)
class ProjectedSlot:
    label: str
    team_id: int | None


def project_bracket(
    template: BracketTemplate,
    probabilities: dict[int, dict[str, float]],
    group_members: dict[str, list[int]],
    thirds_needed: int,
) -> list[tuple[ProjectedSlot, ProjectedSlot]]:
    """Build the single most-likely first-round bracket for display (UI only).

    Projection uses each team's marginal advancement probability: within a group the two highest
    p_advance teams are the projected finishers; the best-p_advance teams outside any group's top
    two are the projected qualifying thirds. This is the conventional "projected bracket" — the
    most-likely occupant per slot, not a joint sample — and is for display only; the simulated
    odds themselves come from the full template-aware Monte Carlo.
    """

    def p_adv(team_id: int) -> float:
        return probabilities.get(team_id, {}).get("p_advance", 0.0)

    finishers: dict[str, list[int]] = {}
    third_by_group: dict[str, int] = {}
    for grp, members in group_members.items():
        ranked = sorted(members, key=p_adv, reverse=True)
        finishers[grp] = ranked
        if len(ranked) >= 3:
            third_by_group[grp] = ranked[2]

    # Projected qualifying thirds: the best-p_advance third-placed teams, ranked best-first.
    ranked_third_groups = sorted(
        third_by_group, key=lambda grp: p_adv(third_by_group[grp]), reverse=True
    )
    qualifying_groups = ranked_third_groups[:thirds_needed]
    thirds = order_thirds(template, qualifying_groups, third_by_group)

    def proj(ref: SlotRef) -> ProjectedSlot:
        return ProjectedSlot(slot_label(ref), _resolve(ref, finishers, thirds))

    return [(proj(a), proj(b)) for a, b in template.first_round]
