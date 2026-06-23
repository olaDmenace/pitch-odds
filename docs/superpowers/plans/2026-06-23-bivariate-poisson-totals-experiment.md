# Goal-Totals Model Experiment — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Test whether a richer joint-goal model (bivariate-Poisson and/or negative-binomial) beats independent-Poisson Dixon–Coles on the Over/Under 2.5 and BTTS markets **out-of-fold**, per the pre-registered decision rule in the experiment spec.

**Architecture:** Parameterise the existing leak-free walk-forward harness with a *fitter* so any candidate scoreline model runs through the same evaluation (RPS + Brier decomposition). Candidates implement one small `ScorelineModel` interface and derive every market by summing an exact-score matrix — exactly like Dixon–Coles today. The experiment is offline; nothing touches production predictions until a candidate clears the decision rule.

**Tech Stack:** Python 3.11, numpy/scipy (L-BFGS-B fitting), pytest. Reuses `model/eval/{backtest,runner,metrics}.py` and `model/eval/platt.py`'s OOF discipline.

**Spec:** `docs/superpowers/specs/2026-06-22-bivariate-poisson-totals-experiment.md` — defer to it for hypothesis, arms, and the decision rule.

---

## File structure

| File | Responsibility |
|---|---|
| `model/src/pitchodds/model/scoreline.py` (create) | `ScorelineModel` + `ScorelineFitter` protocols (the seam). |
| `model/src/pitchodds/model/bivariate_poisson.py` (create) | BP score matrix + `BivariatePoissonModel.fit` (Phase 2). |
| `model/src/pitchodds/model/negbin.py` (create) | NB-overdispersion score matrix + fit (Phase 3). |
| `model/src/pitchodds/eval/backtest.py` (modify) | `walk_forward(fitter=…)` passthrough. |
| `model/src/pitchodds/eval/runner.py` (modify) | `backtest_competition(fitter=…)` passthrough. |
| `model/scripts/experiment_totals.py` (create) | Run all arms OOF, emit the comparison table (Phase 4). |
| `model/tests/test_scoreline.py`, `test_bivariate_poisson.py`, `test_negbin.py` (create) | Unit tests per phase. |
| `model/tests/test_backtest.py` (modify) | Fitter-passthrough regression test. |

---

## Task 1 (Phase 1): Fitter seam — parameterise the harness

**Files:**
- Create: `model/src/pitchodds/model/scoreline.py`
- Modify: `model/src/pitchodds/eval/backtest.py`, `model/src/pitchodds/eval/runner.py`
- Test: `model/tests/test_backtest.py`

- [ ] **Step 1: Define the protocols** — `model/src/pitchodds/model/scoreline.py`

```python
"""The minimal interface the walk-forward harness needs from a scoreline model, so any candidate
(Dixon-Coles, bivariate-Poisson, negative-binomial) can be evaluated through the same leak-free
backtest. Every candidate still derives all markets by summing an exact-score matrix."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import datetime
from typing import Protocol

from .dixon_coles import DEFAULT_MAX_GOALS, DEFAULT_XI, MatchResult, Prediction


class ScorelineModel(Protocol):
    def knows_team(self, team_id: int) -> bool: ...
    def predict(self, home_team_id: int, away_team_id: int) -> Prediction: ...


class ScorelineFitter(Protocol):
    def __call__(
        self,
        matches: Iterable[MatchResult],
        *,
        ref_date: datetime,
        xi: float = DEFAULT_XI,
        max_goals: int = DEFAULT_MAX_GOALS,
    ) -> ScorelineModel: ...
```

- [ ] **Step 2: Write the failing regression test** — append to `model/tests/test_backtest.py`

```python
from pitchodds.model.dixon_coles import DixonColesModel


def test_walk_forward_fitter_passthrough_is_identity():
    # Passing the default fitter explicitly must reproduce the default behaviour byte-for-byte.
    matches = _league(cycles=8)
    default = walk_forward(matches, warmup_matches=24, refit_every=1)
    explicit = walk_forward(matches, warmup_matches=24, refit_every=1, fitter=DixonColesModel.fit)
    assert default == explicit
    assert default.beats_base_rate  # sanity: still the same working result
```

- [ ] **Step 3: Run it — expect failure**

Run: `cd model && uv run pytest tests/test_backtest.py::test_walk_forward_fitter_passthrough_is_identity -q`
Expected: FAIL — `walk_forward() got an unexpected keyword argument 'fitter'`.

- [ ] **Step 4: Add the `fitter` param to `walk_forward`** — `model/src/pitchodds/eval/backtest.py`

Add the import near the others:
```python
from ..model.scoreline import ScorelineFitter
```
Change the signature (add the last parameter, defaulting to the Dixon–Coles classmethod so nothing changes):
```python
def walk_forward(
    matches: Sequence[MatchResult],
    *,
    xi: float = DEFAULT_XI,
    max_goals: int = DEFAULT_MAX_GOALS,
    warmup_matches: int = 380,
    refit_every: int = 1,
    min_test_date: datetime | None = None,
    fitter: ScorelineFitter = DixonColesModel.fit,
) -> BacktestResult:
```
Replace the single fit call inside the loop:
```python
                model = DixonColesModel.fit(train, ref_date=group_date, xi=xi, max_goals=max_goals)
```
with:
```python
                model = fitter(train, ref_date=group_date, xi=xi, max_goals=max_goals)
```
(`DixonColesModel` is already imported in this file for the default and for `MatchResult`.)

- [ ] **Step 5: Add the passthrough to `backtest_competition`** — `model/src/pitchodds/eval/runner.py`

Add the import:
```python
from ..model.dixon_coles import DixonColesModel
from ..model.scoreline import ScorelineFitter
```
Signature + call:
```python
def backtest_competition(
    db: Client, competition_id: int, *, fitter: ScorelineFitter = DixonColesModel.fit
) -> BacktestResult | None:
    ...
    result = walk_forward(
        results,
        warmup_matches=WARMUP_MATCHES,
        refit_every=REFIT_EVERY,
        min_test_date=min(test_dates),
        fitter=fitter,
    )
```

- [ ] **Step 6: Run the full model suite — expect green**

Run: `cd model && uv run ruff check . && uv run black --check src tests scripts && uv run pytest -q`
Expected: all pass, including the new passthrough test and the existing 60+ tests (the gate/diagnostic behaviour is unchanged because the default fitter is Dixon–Coles).

- [ ] **Step 7: Commit**

```bash
git add model/src/pitchodds/model/scoreline.py model/src/pitchodds/eval/backtest.py model/src/pitchodds/eval/runner.py model/tests/test_backtest.py
git commit -m "refactor(eval): walk_forward(fitter=…) seam for candidate scoreline models"
```

---

## Task 2 (Phase 2): Bivariate-Poisson model

**Files:**
- Create: `model/src/pitchodds/model/bivariate_poisson.py`, `model/tests/test_bivariate_poisson.py`

The BP score matrix for home=X, away=Y with rates `(lam, mu)` and shared component `lam3`:
> `P(X=x, Y=y) = exp(-(lam+mu+lam3)) · Σ_{k=0..min(x,y)} [ lam^(x-k)/(x-k)! · mu^(y-k)/(y-k)! · lam3^k/k! ]`
When `lam3 = 0` this collapses to the independent Poisson product — the Dixon–Coles matrix without τ. Cov(X,Y)=lam3 ≥ 0.

- [ ] **Step 1: Write failing tests** — `model/tests/test_bivariate_poisson.py`

```python
import numpy as np
from pitchodds.model.bivariate_poisson import bp_score_matrix


def test_bp_reduces_to_independent_poisson_when_lam3_zero():
    m = bp_score_matrix(1.4, 1.1, 0.0, max_goals=10)
    # Outer product of two Poisson pmfs.
    from math import exp, factorial
    pois = lambda r, k: exp(-r) * r**k / factorial(k)
    assert np.isclose(m[2, 1], pois(1.4, 2) * pois(1.1, 1), atol=1e-9)
    assert np.isclose(m.sum(), 1.0, atol=1e-6)


def test_bp_induces_positive_correlation():
    indep = bp_score_matrix(1.4, 1.1, 0.0, max_goals=12)
    corr = bp_score_matrix(1.4, 1.1, 0.5, max_goals=12)
    x = np.arange(indep.shape[0])
    cov = lambda m: float((np.outer(x, x) * m).sum() - (x @ m.sum(1)) * (x @ m.sum(0)))
    assert cov(corr) > cov(indep) + 1e-6
    assert np.isclose(corr.sum(), 1.0, atol=1e-6)
```

- [ ] **Step 2: Run — expect failure** (`ModuleNotFoundError`).
  Run: `cd model && uv run pytest tests/test_bivariate_poisson.py -q`

- [ ] **Step 3: Implement `bp_score_matrix`** in `model/src/pitchodds/model/bivariate_poisson.py`

```python
from __future__ import annotations

import numpy as np
from scipy.special import factorial


def bp_score_matrix(lam: float, mu: float, lam3: float, *, max_goals: int) -> np.ndarray:
    """Bivariate-Poisson pmf matrix P[x, y] for x,y in 0..max_goals (clamped, renormalised)."""
    n = max_goals + 1
    x = np.arange(n)
    pois_lam = np.exp(-lam) * lam**x / factorial(x)
    pois_mu = np.exp(-mu) * mu**x / factorial(x)
    m = np.outer(pois_lam, pois_mu)
    if lam3 > 0:
        # Add the shared-component convolution term by term (k = shared goals).
        base = np.outer(pois_lam, pois_mu) * np.exp(-lam3)  # k=0 already in the exp factor below
        m = np.zeros((n, n))
        for x_ in range(n):
            for y_ in range(n):
                s = 0.0
                for k in range(min(x_, y_) + 1):
                    s += (lam ** (x_ - k) / factorial(x_ - k)) * (
                        mu ** (y_ - k) / factorial(y_ - k)
                    ) * (lam3**k / factorial(k))
                m[x_, y_] = s
        m *= np.exp(-(lam + mu + lam3))
        _ = base  # readability: documents the k=0 reduction
    m = np.clip(m, 0.0, None)
    total = m.sum()
    return m / total if total > 0 else m
```

- [ ] **Step 4: Run tests — expect pass.** `cd model && uv run pytest tests/test_bivariate_poisson.py -q`

- [ ] **Step 5: Implement `BivariatePoissonModel`** satisfying `ScorelineModel` + `ScorelineFitter`.
  Mirror `DixonColesModel`: same recency-weighted Poisson log-likelihood for attack/defence/home
  advantage, plus **one global `lam3`** parameter (constrained ≥ 0). Fit attack/defence with the
  existing L-BFGS-B routine, then fit `lam3` by a 1-D MLE on the residual correlation (keep it
  simple: a bounded scalar optimise over `lam3 ∈ [0, 0.6]` maximising the BP log-likelihood with
  the strengths fixed). Reuse the cold-start L2 ridge. `predict()` builds `bp_score_matrix` and
  calls the existing `derive_markets`; `knows_team()` matches Dixon–Coles. Provide a `fit`
  classmethod with the **same keyword signature** as `DixonColesModel.fit` so it drops into the
  harness as a `fitter`.

- [ ] **Step 6: Tests for the model** — fit on the synthetic strongly-structured `_league` fixture
  (reuse the pattern from `tests/test_backtest.py`): assert `knows_team`, markets sum/þrange
  validity, and that `predict` returns a `Prediction` whose `markets` keys match Dixon–Coles.

- [ ] **Step 7: Lint/format/test, then commit.**
  `uv run ruff check . && uv run black --check src tests scripts && uv run pytest -q`
  ```bash
  git add model/src/pitchodds/model/bivariate_poisson.py model/tests/test_bivariate_poisson.py
  git commit -m "feat(model): bivariate-Poisson scoreline model (experiment arm)"
  ```

---

## Task 3 (Phase 3): Negative-Binomial (overdispersion) model

**Files:**
- Create: `model/src/pitchodds/model/negbin.py`, `model/tests/test_negbin.py`

NB marginals with mean `r` and dispersion `phi` (variance `r + r²/phi`); as `phi → ∞` it reduces to
Poisson. Independent home/away NB matrix = outer product of two NB pmfs (targets the O/U tails).

- [ ] **Step 1: Failing tests** — `nb_pmf` reduces to Poisson as `phi → ∞`; larger variance than
  Poisson for finite `phi`; `nb_score_matrix(...).sum() ≈ 1`; and `P(total ≥ 3)` rises vs Poisson at
  equal mean (fatter tail). Write them concretely against `pitchodds.model.negbin`.

- [ ] **Step 2: Run — expect failure.**

- [ ] **Step 3: Implement `nb_pmf` + `nb_score_matrix`** (scipy `nbinom` parameterised by mean+phi),
  clamped to `max_goals` and renormalised.

- [ ] **Step 4: Run — expect pass.**

- [ ] **Step 5: `NegBinModel`** with the same `fit`/`predict`/`knows_team` interface (Poisson means
  from the existing strength fit; one global `phi` fit by 1-D MLE on the total-goals series).

- [ ] **Step 6: Model tests** (mirror Task 2 Step 6).

- [ ] **Step 7: Lint/format/test + commit** `feat(model): negative-binomial scoreline model (experiment arm)`.

---

## Task 4 (Phase 4): Comparison harness

**Files:**
- Create: `model/scripts/experiment_totals.py`

- [ ] **Step 1: Implement the runner.** For each competition (reuse `eval.runner.backtest_competition`
  with `fitter=` per arm) and each arm in `{dixon_coles, bivariate_poisson, negbin}`, collect the
  `BacktestResult`. Print one table per arm: per competition the `n`, 1X2 `RPS`, and for O/U + BTTS
  the `model Brier` vs `base Brier`, plus the `REL`/`RES` from `over_decomp`/`btts_decomp`. End with,
  per arm: `beats-base count` for O/U and BTTS, and the competition-weighted 1X2 RPS — i.e. the three
  numbers the §6 decision rule reads. READ-ONLY against Supabase.

- [ ] **Step 2: Run it** — `cd model && uv run python scripts/experiment_totals.py` — and capture the
  table.

- [ ] **Step 3: Commit** `feat(eval): experiment_totals comparison harness`.

---

## Task 5 (Phase 5): Decide and record

- [ ] **Step 1: Apply the §6 decision rule** to the Task 4 table (beats base on O/U **and** BTTS in a
  majority of competitions; 1X2 RPS not worse by >0.002; consistent, not tournament-pathological).
- [ ] **Step 2: Write the verdict** into the experiment spec's "§10 Findings": paste the table, name
  the winner (or the negative result), and state ship-or-stop.
- [ ] **Step 3: Commit** `docs: goal-totals experiment findings`.
- [ ] **If a winner:** a *separate* follow-up plan wires it into `run_predict.py` per competition
  (and later the tournament fit). Not part of this experiment.

---

## Notes for the implementer
- **The seam is the only thing that touches existing eval code.** Keep the default fitter as
  `DixonColesModel.fit` everywhere so the live gate/diagnostic are byte-for-byte unchanged (Task 1
  Step 6 proves it).
- **Every candidate derives markets the same way** — build a score matrix, call `derive_markets`.
  Never model a market directly; that preserves the honesty/consistency of the product.
- **Fit robustly or disqualify.** If BP/NB MLE doesn't converge on per-competition data with the
  cold-start ridge, that arm fails on practicality — record it, don't force it.
- **Runtime:** keep `refit_every=3` (as the gate does) so walk-forward over all competitions stays
  bounded; BP/NB fits are heavier than Poisson.
