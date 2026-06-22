# Goal-Totals Model Experiment (Bivariate-Poisson / Overdispersion)

**Date:** 2026-06-22
**Status:** Scoped for review. This is an **experiment**, not a feature — its deliverable is a
ship-or-learn decision backed by out-of-fold evidence, not necessarily new production code.
**Owner:** model/ (per-competition scoreline model + eval harness)

---

## 1. Hypothesis (pre-registered)

Adding **goal correlation** and/or **overdispersion** to the per-competition scoreline model will
raise *resolution* on the Over/Under 2.5 and BTTS markets enough to beat the base rate out-of-fold,
where the current independent-Poisson Dixon–Coles model sits at parity.

This is falsifiable. If no candidate clears the decision rule (§6), the result is "free-data goal
totals are at their irreducible floor" — a valid, publishable negative outcome that ends the
investment. We commit to that rule **before** seeing results.

## 2. Why this and not recalibration (the diagnostic, recapped)

The totals diagnostic (`scripts/diagnose_totals.py`) decomposed each market's Brier into
reliability − resolution + uncertainty and found the totals are **resolution-limited**, not
mis-calibrated: weighted resolution ≈ 0.0085 (O/U) and 0.0053 (BTTS), with reliability slightly
larger. We then *measured* a Platt recalibration out-of-fold (`scripts/evaluate_platt.py`): it
helped a little on leagues, blew up on tournament-shaped competitions, and — by construction —
cannot raise resolution (a monotonic map preserves ranking). **Resolution is information; only a
better model can add it.** That is what this experiment tests.

## 3. The model, today

`model/src/pitchodds/model/dixon_coles.py` fits home goals ~ Poisson(λ), away goals ~ Poisson(μ)
from time-decayed attack/defence strengths, with the Dixon–Coles τ correction on the four lowest
scorelines, and builds a full exact-score matrix from which **all** markets are summed. The two
teams' goal counts are otherwise independent — the structural gap we're probing.

## 4. Candidate models (the arms of the experiment)

All candidates keep the existing strength model (time decay, home advantage, L2 cold-start ridge)
and the "derive every market by summing the score matrix" principle. Only the **joint goal
distribution** changes. Keep the arm count small and bounded:

1. **Baseline — Dixon–Coles** (independent Poisson + τ). Already implemented; the control.
2. **Bivariate-Poisson (BP).** home = W₁+W₃, away = W₂+W₃ with W₃ a shared Poisson component
   (Karlis–Ntzoufras). Adds one correlation parameter (λ₃ ≥ 0). Targets **BTTS** (a joint event).
3. **Negative-Binomial marginals (NB).** Replace Poisson with NB (a dispersion parameter per
   competition) to fatten the total-goals tails. Targets **O/U 2.5**.
4. **(Stretch) BP + NB / diagonal-inflated BP** — only if 2 or 3 show a signal worth combining.

Explicitly excluded: copulas, neural/ML scoreline models, per-team dispersion. If the simple arms
don't move resolution, exotic ones almost certainly aren't worth it on free data.

## 5. Design — plug into the harness we already have

The load-bearing decision: **reuse the existing out-of-fold machinery** rather than build a new one.

- **Model interface.** Extract a minimal `ScorelineModel` protocol the backtest already implicitly
  uses: `fit(matches, *, ref_date, xi, max_goals, l2) -> model` and `model.predict(home, away).markets`
  + `model.knows_team(id)`. `DixonColesModel` already satisfies it; BP and NB implement it.
- **Parameterise `walk_forward`.** `eval/backtest.py` currently hardcodes `DixonColesModel.fit(...)`.
  Add a `fitter` argument (defaulting to Dixon–Coles, so nothing changes for the gate) so the same
  leak-free walk-forward runs any candidate. `eval/runner.py::backtest_competition` gains the same
  passthrough.
- **Reuse the metrics.** The harness already emits, per market, the reliability curve, the Murphy
  decomposition (`metrics.brier_decomposition`), and the ordered OOF pairs. No new metric code —
  we run each candidate through it and compare.
- **Comparison script.** A new `scripts/experiment_totals.py` runs every candidate across all
  competitions and prints one table: `model × market × {RPS(1X2), Brier, REL, RES, beats-base count}`.

## 6. Decision rule (fixed now, applied after)

A candidate **ships to production** (replaces Dixon–Coles for that competition's scoreline matrix)
only if **all** hold, measured out-of-fold:

1. **Totals win:** it beats the base-rate Brier on O/U 2.5 **and** BTTS in a strict **majority of
   competitions** (today's Dixon–Coles: 2/10 and 1/10), i.e. resolution > reliability for those
   markets in those competitions.
2. **No 1X2 regression:** competition-weighted 1X2 **RPS does not worsen** beyond noise
   (≤ +0.002 vs Dixon–Coles). We do not trade away the market we're good at.
3. **Consistency:** the totals gain isn't driven by 1–2 leagues — it holds across most, and isn't
   pathological on tournament-shaped competitions (the failure mode Platt hit).

If **no** candidate clears (1), we **do not ship**: record the negative result in the spec's
findings, keep Dixon–Coles, and close the totals line of work. Marginal/inconsistent wins are
treated as failures, not "close enough."

## 7. Implementation phases (each independently testable)

1. **`ScorelineModel` protocol + `walk_forward(fitter=…)` passthrough.** Pure refactor; the gate and
   diagnostic must produce *identical* numbers with the default fitter (regression check).
2. **Bivariate-Poisson** (`model/src/pitchodds/model/bivariate_poisson.py`): score matrix + MLE fit.
   Unit tests: reduces to independent Poisson when λ₃→0; matrix sums to 1; recovers a known λ₃ on
   synthetic correlated data; markets derive correctly.
3. **Negative-Binomial variant.** Same interface + tests (recovers Poisson as dispersion→0; fatter
   tails raise P(total ≥ 3)).
4. **`scripts/experiment_totals.py`** — run all arms OOF, emit the comparison table + per-market
   decomposition, against the §6 rule.
5. **Decide + write findings** into this doc. If a winner: a follow-up plan wires it into
   `run_predict.py` (and later the tournament fit) per-competition; otherwise: documented stop.

## 8. Risks & honest caveats

- **BP only models non-negative correlation,** and football goals are often ~0 or slightly negative
  (one team dominating) — which is *why* Dixon–Coles used τ instead of a correlation term. BP may
  simply not help; NB-overdispersion may be the larger lever for O/U. Testing both is the point.
- **Fitting cost/convergence:** BP MLE (EM or numerical) is heavier than Poisson. Must converge on
  per-competition data with the existing cold-start L2; reuse `refit_every` to bound walk-forward
  runtime. A candidate that can't fit reliably is disqualified.
- **Resolution estimates are noisy** at these sample sizes (binned resolution is upward-biased) — the
  majority-of-competitions rule (§6) guards against celebrating noise in one league.
- **Scope creep:** hard cap at the four arms in §4.

## 9. Out of scope
- Shipping anything to production predictions/tournament before the decision rule is met.
- Changing the 1X2 methodology or the strength model (time decay / home advantage / ridge).
- Re-running the live gate (this experiment is offline; if a model wins, a separate plan adopts it).

## 10. Findings (filled in after Phase 5)
_TBD — the experiment's output: the comparison table, the per-market verdict, and ship-or-stop._
