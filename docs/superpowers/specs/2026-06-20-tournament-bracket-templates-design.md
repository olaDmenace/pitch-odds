# Tournament Bracket Templates — Design Spec

**Date:** 2026-06-20
**Status:** Implemented. World Cup (ranked-fill thirds) and Euros (exact UEFA thirds table) templates
are live; the exact-thirds mechanism (`thirds_combinations`) shipped alongside the Euros. Remaining
optional follow-ups: the World Cup's 495-row exact table, and improvement #2 (ingesting real draws).
**Owner:** model/ (Monte Carlo tournament simulator)

---

## 1. Goal

Replace the **random knockout draw** in the tournament simulator with the **real, statically-known
bracket structure** for each tournament, so that title / finalist / advancement odds reflect the
actual path teams would take (e.g. "the winner of Group A meets the runner-up of Group B in the
round of 32"), not a uniformly random pairing among qualifiers.

This is the single highest-value accuracy improvement available without a new data source, because
the knockout *template* is fixed and public **before the tournament starts** — only the *teams*
filling the slots are unknown, and those we already simulate.

## 2. Background — why the draw is random today

`model/src/pitchodds/model/tournament.py::simulate_tournament` simulates each tournament many times:
group results are sampled from the Dixon–Coles score matrix, group tables are ranked, the top two
per group (plus the best thirds needed) qualify, and then:

```python
# tournament.py:166-167  ← the only thing this spec changes
bracket = qualifiers[:]
rng.shuffle(bracket)
```

The knockout loop *below* those two lines (`tournament.py:168-182`) already walks a **fixed** single-
elimination tree: it pairs `bracket[0]`-v-`bracket[1]`, `bracket[2]`-v-`bracket[3]`, …, then pairs the
winners of adjacent ties, and so on. The bracket is only "random" because the **initial ordering** of
`bracket` is shuffled. **Order that initial array per the real template and the existing tree becomes
the real bracket.** No change is needed to the knockout-resolution loop, `advance_prob`, or `wdl`.

The reason it was left random: football-data.org's free tier carries the knockout *stage labels*
(`LAST_16`, etc.) but the knockout fixtures have `TBD` teams until each round is drawn — so the wiring
isn't in the data. We supply the wiring ourselves as a static artifact.

## 3. Scope

**In scope**
- A static, per-competition **bracket template** describing the first knockout round as an ordered
  list of ties, each tie referencing two group finishing positions (e.g. `1A` vs `2B`).
- Resolving those slot references to the actual teams that finished in those positions **in each
  simulation**, to build the initial `bracket` array in template order (no shuffle).
- A **graceful fallback** to the current random draw when no template exists for a competition
  (so nothing regresses for tournaments we haven't templated, e.g. the Champions League league-phase
  format).
- Templates for the tournaments we actually simulate today (World Cup; Euros / continental cups that
  use a groups→knockout shape).

**Out of scope (explicitly deferred)**
- Ingesting real knockout matchups *as they are drawn* to replace simulated slots (this is
  improvement **#2**; the template design must not preclude it — see §8).
- Seeding/strength priors for cold-start national teams (improvement **#3**).
- Full draw-constraint modelling — pots, no same-group/confederation pairings (improvement **#4**).
- The **exact FIFA "best-thirds combination" table** (495 rows for the 48-team WC). Phase A uses a
  ranked-fill approximation for third-placed slots (§5.3); the exact table is an optional Phase B.

## 4. Non-goals / honesty

This keeps the simulator "pragmatic and approximate by design" (the module docstring and the honesty
contract). Templated brackets sharpen *path-dependent* odds (finalist, specific deep runs); title odds
were already fairly robust to pairing. Low-confidence / cold-start flagging in the UI is unchanged.

## 5. Design

### 5.1 Data model

New module `model/src/pitchodds/model/brackets.py`:

```python
from __future__ import annotations
from dataclasses import dataclass

@dataclass(frozen=True)
class GroupSlot:
    """A first-round bracket position filled by a group finisher."""
    group: str       # "A", "B", …
    position: int    # 1 = winner, 2 = runner-up

@dataclass(frozen=True)
class ThirdSlot:
    """A first-round position filled by one of the qualifying best-third-placed teams."""
    rank: int        # 1 = best qualifying third, 2 = second-best, … (ranked-fill, Phase A)

SlotRef = GroupSlot | ThirdSlot

@dataclass(frozen=True)
class BracketTemplate:
    competition_code: str          # football-data competition code, e.g. "WC", "EC"
    n_groups: int                  # expected number of groups
    # First knockout round as ORDERED ties. Flattening these in order yields the initial
    # `bracket` array consumed by the existing knockout tree (tournament.py:168+).
    first_round: list[tuple[SlotRef, SlotRef]]

# Registry, keyed by competition code. Missing code => fall back to the random draw.
TEMPLATES: dict[str, BracketTemplate] = { ... }

def get_template(competition_code: str, *, n_groups: int, knockout_slots: int) -> BracketTemplate | None:
    """Return the template iff one exists AND its shape matches this tournament instance
    (n_groups and 2*len(first_round) == knockout_slots); otherwise None (caller falls back)."""
```

`first_round` ordering **is** the bracket: ties at index `2k` and `2k+1` feed the same next-round tie.
Encode it so that the two ties of each eventual semi-final sit in opposite halves, matching the
official bracket — this is a one-time transcription from the published bracket diagram.

### 5.2 Resolving slots per simulation

`simulate_tournament` already computes, per group, `ranked = sorted(teams, …)`. Capture the finishing
order so slots can be resolved:

- Build `group_finishers: dict[str, list[int]]` = `{group_name: ranked}` each sim.
- Build the ordered list of **qualifying thirds** (the `thirds[:thirds_needed]`, already ranked best→worst at `tournament.py:160-162`).
- Resolve each `SlotRef`:
  - `GroupSlot(group, position)` → `group_finishers[group][position-1]`
  - `ThirdSlot(rank)` → `qualifying_thirds[rank-1]`
- Flatten `first_round` ties in order into the initial `bracket` list. **Remove the shuffle.**

The downstream knockout loop is unchanged.

### 5.3 Best-thirds handling (Phase A approximation)

The exact rule assigns each qualifying third to a specific slot via a combination table keyed on
*which* groups produced the thirds. Phase A instead fills `ThirdSlot(rank=k)` with the k-th best
qualifying third (the `thirds` list is already globally ranked). This is a strict improvement over a
fully random draw — the top-two pairings (the bulk of the structure and the strongest signal) are now
exact, and thirds land in plausible, strength-ordered slots. The exact table is Phase B and slots in
behind the same `ThirdSlot` abstraction without touching the simulator.

### 5.4 Wiring into the simulator

In `tournament.py`, accept an optional template and choose draw mode:

```python
def simulate_tournament(matches, model, *, n_sims=10000, seed=0, template: "BracketTemplate | None" = None):
    ...
    use_template = template is not None and template_matches_shape(template, n_groups, knockout_slots)
    ...
    # per sim, after qualifiers/thirds are determined:
    if use_template:
        bracket = build_bracket(template, group_finishers, qualifying_thirds)
    else:
        bracket = qualifiers[:]
        rng.shuffle(bracket)
```

`scripts/run_tournament.py` resolves the template by competition code (it already knows the
competition) via `get_template(...)` and passes it in. When `None`, behaviour is byte-for-byte the
current random draw.

## 6. File structure

- **Create** `model/src/pitchodds/model/brackets.py` — data model, `TEMPLATES` registry, `get_template`,
  `build_bracket`, `template_matches_shape`.
- **Modify** `model/src/pitchodds/model/tournament.py` — capture `group_finishers` + ranked thirds;
  add `template` param; branch draw mode (replace `tournament.py:166-167`).
- **Modify** `model/scripts/run_tournament.py` — look up the template by competition code, pass it in,
  and record which draw mode was used in the sim notes.
- **Create** `model/tests/test_brackets.py` — template/resolution unit tests.
- **Modify** `model/tests/test_tournament.py` — templated-draw integration test.
- No schema change. (Optionally store a `draw_mode: "template" | "random"` flag inside the existing
  `tournament_sim` row's JSON so the UI can footnote it — nice-to-have, not required.)

## 7. Testing & acceptance criteria

1. **Determinism of structure:** given fixed group finishers, `build_bracket` returns the exact slot
   order the template specifies (no RNG involved). Unit test with a small hand-checked 4-group / 8-slot
   template.
2. **Shape guard:** `get_template` returns `None` when `n_groups` or `knockout_slots` don't match the
   template (e.g. a competition whose format changed), and the simulator falls back to the random draw
   with no error.
3. **No-template fallback is unchanged:** for a competition with no template, output equals the current
   implementation for the same `seed` (byte-for-byte) — protects existing behaviour.
4. **Templated run is sane:** on a synthetic 8-group tournament with one clearly-strongest team placed
   so the template sends it the easiest path, its `p_winner` is **≥** its `p_winner` under the random
   draw (path matters and is applied in the expected direction).
5. **Probabilities still sum correctly:** `p_advance ≥ p_final ≥ p_winner` per team, and `Σ p_winner ≈ 1`.
6. `uv run ruff check . && uv run black --check . && uv run pytest` all pass; full type hints on new code.

**Definition of done:** the World Cup simulation runs with `draw_mode = "template"` against the live DB,
the existing `/competition/[code]` tournament page renders unchanged, and at least one templated and one
fallback competition are exercised by tests.

## 8. Forward-compatibility with improvement #2 (ingesting real draws)

When a knockout round is actually drawn, football-data populates those fixtures. The `SlotRef`
abstraction leaves room for a future `KnownTie(match_id)` slot type (or a pre-resolved override map)
so already-drawn rounds replace simulated slots while undrawn rounds still resolve via the template.
Out of scope here, but the design does not block it.

## 9. Open questions

- **Euros / continental cup codes & shapes:** confirm the football-data competition codes and exact
  group counts for the continental cups we intend to template, then transcribe each bracket diagram
  once. (World Cup first; others as their formats are confirmed.)
- **Champions League:** the current "Swiss" league-phase + knockout format is a different shape (no
  classic groups). It is intentionally left to the fallback for now; templating it is a separate spec.
