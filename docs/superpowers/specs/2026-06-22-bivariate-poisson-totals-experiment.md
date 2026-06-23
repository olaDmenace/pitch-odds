# Goal-Totals Model Experiment (Bivariate-Poisson / Overdispersion)

**Date:** 2026-06-22
**Status:** **Complete (2026-06-23) — negative result, DO NOT SHIP** (see §10). This is an
**experiment**, not a feature — its deliverable is a ship-or-learn decision backed by out-of-fold
evidence, not necessarily new production code.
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

## 10. Findings (Phase 5 — 2026-06-23)

**Verdict: DO NOT SHIP. Neither candidate clears the §6 rule. The totals line of work is closed;
Dixon–Coles stays.** This is the pre-registered negative outcome from §1 — recorded, not buried.

Ran `scripts/experiment_totals.py` out-of-fold across the 10 competitions with enough history (the
same leak-free walk-forward as the gate, swapping only the `fitter`). Headline comparison:

| arm | wtd 1X2 RPS | O/U 2.5 beats base | BTTS beats base |
|---|---|---|---|
| Dixon–Coles (control) | 0.2069 | 2/10 | 1/10 |
| Bivariate-Poisson | 0.2070 (+0.0001) | 2/10 | 1/10 |
| Negative-Binomial | 0.2069 (±0.0000) | 2/10 | 1/10 |

- **§6(1) totals win — FAILS.** Both arms beat base on O/U in 2/10 and BTTS in 1/10 competitions —
  identical to the control and far short of the 6/10 majority. Not a single competition flipped to
  beating base under either model.
- **§6(2) no 1X2 regression — passes** (BP +0.0001, NB ±0.0000; both within the ±0.002 tolerance) —
  but moot, since (1) already fails.
- **§6(3) consistency — moot.** Per-competition Brier deltas are near-identical across all three
  arms (e.g. O/U delta differs by ≤0.001 in 9/10 competitions). BP nudges BTTS in the right
  direction in a few leagues (comp 2001: 0.0537→0.0491; 2014: 0.0060→0.0038) since correlation acts
  directly on the joint BTTS event — but it's both too small to flip any competition and offset by
  small regressions elsewhere (2002, 2015). NB is essentially indistinguishable from the control.

**Why it failed (confirms the §2 diagnosis).** The totals are **resolution-limited, not
shape-limited.** Both arms are *mean-preserving* by construction (BP's λ₃ reshapes correlation, NB's
φ reshapes the tails — neither moves the marginal scoring rates the O/U 2.5 / BTTS boundaries sit
on). The recency-weighted MLEs land on near-zero λ₃ and near-Poisson φ because free-data,
per-competition samples carry little correlation/overdispersion signal, so both models collapse back
toward Dixon–Coles. Adding distributional richness cannot manufacture the discrimination
(*resolution = information*) that the data doesn't contain — exactly what §1 said would make this a
publishable floor result. The §4 stretch arm (BP+NB) is **not pursued**: combining two levers that
each moved nothing is not worth the complexity (§4 hard cap, §8 scope-creep guard).

**What ships from this experiment:** nothing to production predictions — but the `ScorelineModel` /
`ScorelineFitter` seam (Phase 1), the two candidate models, and this harness are kept in the tree as
the reusable apparatus for any future scoreline-model question. The honest public takeaway: on free
football data, our goal-totals forecasts sit at their irreducible floor, and we don't claim an edge
we can't evidence.
