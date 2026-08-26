# Model changelog & improvement queue

`HANDOVER.md` §6 specifies the original Dixon–Coles model. This file records **what actually
ships today**, every change made since, the evidence that justified it, and what is queued
next. `model/src/pitchodds/model/shipconfig.py` is the executable source of truth — both
`run_predict` (what users see) and the backtest gate derive their fit from it, so the public
calibration page always describes the model we ship.

_Last updated: 2026-08-27._

## What ships today

| Component | Setting | Why |
|---|---|---|
| Core | Dixon–Coles, per competition, never pooled | HANDOVER §6 |
| Recency decay | per-competition ξ from `data/xi_weights.json` (else 0.0018) | pre-registered walk-forward (`scripts/experiment_xi.py`) |
| xG blend | targets = 0.75·xG + 0.25·goals where xG exists | xG experiment; falls back to goals per match, so no bias when xG is missing |
| Cold start | ridge L2 = 3.0 under 100 finished matches | stops a sparse competition producing overconfident numbers |
| National teams | Elo prior + `PRIOR_L2`; neutral venues pin home advantage to 0 | tournaments have too few matches per team |
| **League newcomers** | **per-team ridge `NEWCOMER_L2/(1+eff_k)`, `NEWCOMER_L2 = 5.0`** | see 2026-08-22 below |
| Debut teams | never skipped: a club with no history gets a league-average rating | see 2026-08-22 below |

## Changes since the handover

### 2026-08-22 — League-newcomer guard (`NEWCOMER_L2`)
Promoted clubs with one match in the data got degenerate maximum-likelihood strengths
(ADO Den Haag: expected goals 0.007 from a single lost opener), which produced 99%-certain
market calls against bookmaker coin-flips. Fix: a per-team ridge penalty scaled by inverse
effective sample size — thin-sample teams shrink hard toward the league-average team at the
data's own goal level; a 30+ match club feels almost nothing. Lives in **both** fit paths
(`dixon_coles.py` and `xg_blend.py`, the one that ships).
- **Evidence** (`scripts/experiment_newcomer.py`, walk-forward over 369 early-season matches
  in 9 leagues): RPS **0.2085 → 0.1946**; degenerate calls (≥95% in any market) **29 → 0**.
- Regression test: `tests/test_dixon_coles.py::test_newcomer_ridge_tames_one_match_teams`.

### 2026-08-22 — Debut-team fallback
A club with no history in a competition used to be *skipped* — its fixtures had no
prediction and their match pages 404'd (12 fixtures, Arsenal–Coventry among them). Debut
teams now start at a league-average rating that sharpens with each match played. The 12
historical gaps render as no-call pages: **predictions are never written after kickoff.**

### Earlier
xG blending, per-competition ξ, Elo priors for national teams, neutral-venue handling,
cold-start ridge — each adopted from its own pre-registered experiment under `model/scripts/`.

## Improvement queue — one at a time, evidence first

**Standing rule:** no model change ships without a leak-free walk-forward showing it wins,
and no two changes ship together (simultaneous changes destroy attribution). Early season is
the noisiest measurement window of the year, so the queue is deliberately paused.

**Paused until matchday 5 (~mid-September 2026).** The 2026-27 openers scored RPS ~0.22
against an in-season ~0.19; theory says this recovers as rounds feed the refit.
**Tripwire:** if RPS is still above **0.21** once the big leagues pass matchday 5, the
early-season explanation has expired and it becomes an investigation.

Then, in order:
1. **Market-anchored shrinkage** — shrink probabilities toward the de-vigged market
   consensus. Largest expected gain (the market is the strongest single predictor known).
   Must be disclosed on the calibration page: this is using the market as a prior, *not*
   value-betting against it.
2. **Rest days / fixture congestion** — cheap, testable, matters once midweek Europe starts.
3. **Per-team home advantage** (shrunk), instead of one league-wide constant.
4. **Confirmed lineups** ~1h before kickoff — a pre-kickoff re-prediction. Needs a new data
   source; medium effort.
5. **Monthly Platt recalibration** — the calibrator exists in `eval/platt.py`; applying it
   periodically keeps published probabilities honest as a season drifts.

**Rejected, permanently:** selecting legs or predictions to "beat" the market's implied
rates (value betting) — see `ROADMAP.md` §3.1. Accuracy is improved by better information,
never by inflating confidence.
