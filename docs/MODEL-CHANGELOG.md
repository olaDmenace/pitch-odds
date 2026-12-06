# Model changelog & improvement queue

`HANDOVER.md` §6 specifies the original Dixon–Coles model. This file records **what actually
ships today**, every change made since, the evidence that justified it, and what is queued
next. `model/src/pitchodds/model/shipconfig.py` is the executable source of truth — both
`run_predict` (what users see) and the backtest gate derive their fit from it, so the public
calibration page always describes the model we ship.

_Last updated: 2026-12-06._

## What ships today

| Component | Setting | Why |
|---|---|---|
| Core | Dixon–Coles, per competition, never pooled | HANDOVER §6 |
| Recency decay | per-competition ξ from `data/xi_weights.json` (else 0.0018) | pre-registered walk-forward (`scripts/experiment_xi.py`) |
| xG blend | targets = 0.75·xG + 0.25·goals where xG exists | xG experiment; falls back to goals per match, so no bias when xG is missing |
| Cold start | ridge L2 = 3.0 under 100 finished matches | stops a sparse competition producing overconfident numbers |
| National teams | Elo prior + `PRIOR_L2`; neutral venues pin home advantage to 0 | tournaments have too few matches per team |
| **League newcomers** | **per-team ridge `NEWCOMER_L2/(1+eff_k)`, `NEWCOMER_L2 = 5.0`** | see 2026-08-22 below |
| **Market blend** | **each prediction mixed, in expected-goals space, 80% bookmakers' de-vigged consensus and 20% model when a price exists (`MARKET_BLEND_W = 0.8`)** | see 2026-12-05 and 2026-11-28 below |
| Debut teams | never skipped: a club with no history gets a league-average rating | see 2026-08-22 below |

## Changes since the handover

### 2026-12-06 - Second xG source: football-data.co.uk season files (SHIPPED)
Found while building the shot stand-in below: from 2026-27 the season files we already read
for historical odds carry xG per match (`HxG`/`AxG`) for all eight leagues they cover,
including the three that never had xG. Earlier seasons' files do not.

- **Same thing as Understat?** On the 332 team-matches this season where we hold both:
  correlation 0.94, mean absolute difference 0.28. The files run lower (mean 1.55 vs 1.69),
  and sit closer to actual goals (league means within 0.1 in the top five).
- **Does filling the gap harm?** `scripts/experiment_fd_xg.py`, read-only: the five leagues
  that ship an xG blend, 405 matches played since the gap opened (2026-09-20), weekly refit,
  shipped weight/decay/newcomer guard, fit strictly before each match. Rule set beforehand:
  fill unless clearly worse (z > +2), since this restores an input the shipped model already
  uses and changes no setting.

  | | RPS now (goals fallback) | RPS filled | diff | z |
  |---|---|---|---|---|
  | All five (n=405) | 0.2016 | 0.1991 | -0.0025 | -1.3 |
  | BL1 / PD / FL1 / SA / PL | | | -0.0100 / -0.0005 / -0.0031 / +0.0008 / -0.0008 | |

  Not worse; O/U Brier 0.2405 -> 0.2386. Too few matches to call it a proven gain.
- **What it changed.** First run 2026-12-06: `scripts/run_ingest_fd_xg.py` wrote 442 top-five rows
  (and 449 for Championship, Eredivisie and Primeira Liga, unused while their xG weight
  is 0) into `match_xg` with `source='football-data.co.uk'`. It never overwrites another
  source's row, and Understat's ingest replaces these rows when it catches up
  (`run_ingest_xg.py` now names its source). Pipeline step added after the Understat step,
  best-effort. No `shipconfig` or weight change.
- **Caveat.** Two providers now feed one fit; the newer runs about 9% lower. The files lag
  results by a few days, so the most recent round still falls back to goals.
- **Shot stand-in (below): on hold.** With real xG now arriving for all eight leagues, shots
  would only backfill past seasons of the three leagues where its evidence was weakest. The
  better follow-up is the xG-weight experiment for those three once a season of xG exists.

### 2026-12-06 - xG source down; a shot-based stand-in PASSES OFFLINE, not shipped yet
**The gap.** Understat, our only xG source (top-5 leagues), has served a maintenance page since
early November 2026 with no return date. `match_xg` holds nothing after 2026-09-19: about 470
finished top-5 matches this season have no xG, so the fit has quietly fallen back to goals for
them. Championship, Eredivisie and Primeira Liga never had xG. Free alternatives checked on
2026-12-06: FBref lost its xG feed in January 2026; FotMob and SofaScore are unofficial
scrapers (FotMob was returning 401); a reliable feed is paid.

**Test** - `scripts/experiment_shots_proxy.py`: the football-data.co.uk files we already cache
for odds carry shots and shots on target for every match. Stand-in = goals per shot on target
(about 0.34; the off-target coefficient fitted to zero in every league), fitted per league on
earlier seasons only, then blended into the fit targets exactly as xG is. Same 2,895
out-of-sample matches as the market tests (8 leagues, 2025-26, weekly refit, fit strictly
before each match). Pre-registered rule: RPS better by at least 0.001 and O/U Brier not worse
by more than 0.0005.

| Stand-in weight | RPS | vs goals only | z | O/U Brier | vs goals only |
|---|---|---|---|---|---|
| 0 (goals only) | 0.2050 | | | 0.2498 | |
| 0.25 | 0.2038 | -0.0013 | -4.5 | 0.2469 | -0.0028 |
| **0.5** | **0.2032** | **-0.0018** | **-3.3** | 0.2454 | -0.0044 |
| 0.75 | 0.2034 | -0.0017 | -2.0 | 0.2451 | -0.0047 |

- **Passes the rule** at every weight. Top-5 leagues: -0.0023 at 0.5 (z -3.0). The three
  leagues with no xG source: -0.0010 at 0.5 (z -1.3), -0.0008 at 0.25 (z -2.0). Better or
  level in seven of eight leagues; Primeira Liga is flat to slightly worse (+0.0001 at 0.5).
- **What this does not show.** It compares the stand-in with goals only, not with real xG, so
  it says nothing about replacing xG where we have it. The offline model has less history than
  production. And with the market blend at 0.8 the model is a fifth of a published number
  where a price exists, so the visible effect is about a fifth of these figures.
- **Not shipped.** Production needs a weekly shots ingest (team names mapped as
  `ingest_odds_history.py` already does), shots used only for matches with no xG, and then the
  production walk-forward (`run_backtest.py` through `shipconfig`) as the actual gate. The
  weight to carry into that test is 0.5, chosen here, not re-tuned there.

### 2026-12-05 - Market blend weight raised to 0.8 (`MARKET_BLEND_W = 0.8`)
Owner decision on the evidence below. Only the weight changed; the mechanism is the one adopted
on 2026-11-28. Public copy (About, Calibration, `llms.txt`) now says "mostly bookmaker prices",
not "half and half".

**Evidence** - `scripts/experiment_offline_market.py --json`, the same 2,895 out-of-sample
matches (8 leagues, 2025-26, weekly refit), each weight scored on the same matches:

| Market weight | RPS | vs w=0.5 |
|---|---|---|
| 0 (model) | 0.2050 | |
| 0.5 (previous) | 0.2006 | |
| 0.6 | 0.2000 | better, z -6.0 |
| 0.7 | 0.1995 | better |
| **0.8 (now)** | **0.1991** | **better, z -5.1** |
| 0.9 | 0.1987 | better |
| 1.0 (market) | 0.1985 | better, z -4.2 |

- The gain holds in both halves of the season, and the best weight is 0.8-1.0 in every one of
  the eight leagues.
- **Why 0.8 and not 1.0:** a round, fixed weight (nothing fitted). The last step to 1.0 is worth
  0.0006 RPS and would leave the model no say.
- **What it does not do: picks do not land more often.** The strongest pick each day lands
  67.3% at w=0, 0.5 and 1.0 (67.8% at 0.8). Picks at >= 70% land 84.0% at 0.5 (n=250), 82.1%
  at 0.8 (n=263), 81.1% at 1.0 (n=280). The gain is in calibration: picks at >= 80% landed
  82.4% at 0.5 and 87.1% at 0.8. No hit-rate claim may be made from this change.
- **Caveats.** The experiment blends in probability space; production blends in expected-goals
  space. The offline model has no xG and less history than production, so it flatters the
  market a little. At 0.8 a stale or thin odds snapshot moves a number more than it did at 0.5.
- **Championship.** The weakest league for the model and the reason this was looked at: offline
  (550 matches) model hit 43.1% vs the market favourite 46.2%, RPS 0.2260 model / 0.2203 at 0.5 /
  0.2179 at 0.8 / 0.2167 market, and the model is overconfident there (calls of 54% landed 47%).
  Live, on 93 Aug-Sep matches, model 35.5% vs market favourite 45.2%. No league-specific rule
  was added: the heavier blend is the fix being tried, and it gets judged on the live record.
- **To check after about four weeks of live matches:** whether the 80%+ calls are still
  overconfident (12 of 18 landed between 23 Aug and the outage, mostly DED and PPL), and the
  Call of the Day selection rule. Too few blended matches (69) to judge on 2026-12-05.
- Tests: `tests/test_market.py` is unchanged; it does not depend on the weight's value.

### 2026-12-05 - Slip legs: what the blend fixes, and a leg guard TESTED AND NOT ADOPTED
Question: can the slips land more often? No change to `slips.py`.

- **Live legs (275 settled, 243 of them built from the pure model before the outage).** Legs
  where our probability was at or below the price-implied one landed 76.6% (n=124). Legs more
  than 5 points above it landed 47.6% (n=82) while we said about 69%. Ranking legs by our own
  probability picked out the model's disagreements with the market, which is where it was wrong.
- **Replay of the shipped builder on the 2,895 offline matches (208 days, 1X2 and O/U legs):**

  | Leg probabilities from | Call of the Day | Banker | 3x | 5x | All legs: landed / we said |
  |---|---|---|---|---|---|
  | pure model | 73.9% (n=134) | 58.1% (n=74) | 26.1% | 14.0% | 58.0% / 64.7% |
  | blend 0.5 | 80.7% (n=119) | 68.3% (n=60) | 24.6% | 12.9% | 63.1% / 63.2% |
  | blend 0.8 (ships) | 80.2% (n=116) | 69.4% (n=62) | 26.7% | 15.4% | 64.7% / 63.1% |

  The blend removes the overstatement; the Call of the Day and the Banker gain 6 and 11 points
  over the pure-model builder. The 3x and 5x tiers barely move: their land rate is set by the
  target odds.
- **Not adopted:** dropping legs more than 3 points above the price (Call 81.0%, Banker 71.0%),
  and ranking legs by the lower of our probability and the price (Call 82.5%, Banker 71.2%).
  Each is 1-2 points on about 116 and 62 slips, well inside the noise (standard error about 4
  and 6 points). At 0.8 almost no leg sits 5 points above the price, so a 5-point guard changes
  nothing. Do not re-run unless the blend weight changes.
- Under 2.5 legs were the worst live (47.6% of 63, we said 60.8%). Offline the pure model shows
  the same (50.7% vs 59.0%); at 0.8 it is 54.0% vs 56.1%. Watch on the live record.

### 2026-11-28 - Live record: staleness limit and 90-minute results

- **Outage.** The database was paused and the scheduled jobs stopped from 2026-09-21 to
  2026-11-28. No predictions were refreshed in that time.
- **Staleness limit** (`MAX_PREDICTION_AGE = 7 days` in `scripts/score_predictions.py`). A
  prediction older than 7 days at kickoff does not count toward the live record. Without it,
  689 outage matches were scored against September predictions (41 days old on average, up
  to 110). In normal running the scored prediction is hours old (previous maximum 4.6 days),
  so the limit changes nothing outside an outage. Those 689 matches are no-calls.
- **90-minute results.** Nine World Cup knockout ties had been stored with extra-time and
  penalty goals. After the mapper fix and a re-ingest they hold the 90-minute score and were
  re-scored (`RESCORE_IDS`): four recorded hits became misses. No slip had a leg on them.
- Live record after both: 650 scored calls, 48.9% 1X2 hit rate, RPS 0.2033.

### 2026-11-28 - Market blend adopted (`MARKET_BLEND_W = 0.5`)
Owner decision, reversing 2026-09-08: the product is now a guide for bettors, so forecast
accuracy outranks "the numbers are entirely our own". `run_predict` reads the captured odds
for each upcoming fixture (`consensus_view`: latest snapshot per bookmaker, de-vigged, then
averaged), inverts them to an expected-goals pair, mixes that 50/50 with the model's pair and
rebuilds the scoreline matrix with the model's rho (`blend_prediction`). All three markets are
still sums of one matrix. A fixture with no price ships the pure model; the run log says how
many were blended and `model_runs.params.market_blend_w` records the weight.
- **Evidence:** the offline experiment below - RPS 0.2050 model, 0.2006 at w=0.5, 0.1985 market.
- **Why 0.5 and not the optimiser's ~0.9:** fixed and pre-registered, takes about two thirds of
  the gain, and keeps the model a real input so one stale or thin snapshot cannot swing a number.
- **Off switch:** `PITCHODDS_MARKET_BLEND_W=0`.
- **Known gap:** `run_backtest` (the calibration page) still evaluates the pure model, because
  historical odds do not exist for every backtested match. The calibration page says so; the
  live record (`prediction_scores`) measures exactly what was published. Not yet run end to end
  against the database (unreachable on 2026-11-28) - verify the first pipeline run's log line.
- Tests: `tests/test_market.py` (consensus, zero-weight identity, one-matrix invariant, env override).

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

## Model vs bookmaker, offline - 2026-11-28

`scripts/experiment_offline_market.py`. Runs from the football-data.co.uk CSVs in
`data/odds_cache` (results + pre-match and best-price odds, 8 leagues), so it needs no
database. Walk-forward over the whole 2025-26 season, refit weekly, **2,895 out-of-sample
matches**. Caveat: the cache holds 2-3 seasons per league and no xG, so the model here is a
floor for production, not a copy of it.

| Question | Result |
|---|---|
| Who forecasts better? (RPS) | market 0.1985, 50/50 blend 0.2006, model 0.2050. Every blend weight beats the pure model (z -7 to -10). |
| Most likely outcome at >= 70% | lands 80-84%. Return per unit: model +1.1%, blend +3.4% at the average price; +3.6% / +6.0% at the best price. n ~ 250, standard error ~3 points, so "about break-even, possibly slightly positive" - not a proven edge. |
| Strongest pick each day, >= 70% | offered on 111 of 208 days, **landed 81%**, return -0.5% (average price) / +2.1% (best price). |
| "Value" picks (probability x price > 1) | **lose 14-21%** at every edge threshold, for the model and the blend. |
| Cost of the margin | 6.7% at the average price, 2.8% at the best price. Backing everything blindly: -8.0% vs -4.0%. |

What this says, in order of confidence:
1. **The market is the better forecaster and blending toward it helps.** This overturns the
   2026-09-08 "imperceptible" reading: on 2,895 matches instead of 339 the gain is large and
   unambiguous. Adopting a market blend is now an owner decision about identity, not evidence.
2. **Value betting against the market loses money.** The standing rejection holds, with far
   more data behind it.
3. **A high hit rate is achievable honestly** (about 4 days in 5 for a single >= 70% pick), but
   a high hit rate is not profit: at those prices the long-run return is roughly zero.
4. **Best-price shopping is the one lever worth about 4 points on every bet**, whatever is
   backed. It is the only "make the bettor better off" feature the data supports outright.
5. Accumulators multiply the margin per leg. Nothing here supports selling them as value.

## Improvement queue — one at a time, evidence first

**Standing rule:** no model change ships without a leak-free walk-forward showing it wins,
and no two changes ship together (simultaneous changes destroy attribution).

**Tripwire cleared 2026-09-07.** The early-season RPS spike recovered as predicted: openers
scored ~0.22, the 14-day average is now **0.2060** against a 0.2360 base rate, below the
0.21 tripwire. The queue is open.

### Status board

| # | Item | Status |
|---|---|---|
| 1 | Market-anchored shrinkage | **Tested; NOT adopted 2026-09-08.** Flat w=0.2 is real but imperceptible; gated is unproven. Model stays our own. |
| 2 | BTTS prices for slip legs | **Shipped 2026-09-07** (migration 0038) |
| 3 | Rest days / fixture congestion | **Shelved — next up.** Computable from data we already hold (fixture dates per team); no new source. Not started so that shrinkage lands first. |
| 4 | Per-team home advantage (shrunk) | **Shelved.** Cheap; do it after rest days so attribution stays clean. |
| 5 | Confirmed lineups ~1h pre-kickoff | **Shelved — blocked on data.** Needs a lineup source we don't have; medium effort. Revisit if a free feed appears. |
| 6 | Monthly Platt recalibration | **Shelved — TESTED AND REJECTED 2026-09-07.** See below. |
| 7 | Shot-based stand-in where xG is missing | **Passed offline 2026-12-06; on hold.** Superseded for now by real xG from the football-data.co.uk season files. See 2026-12-06 above. |
| 8 | xG weight for Championship, Eredivisie, Primeira Liga | **Waiting on data.** They have xG from 2026-27 only; rerun `experiment_xg.py` for them after a full season. |

### 1. Market-anchored shrinkage — proven, decision pending

`scripts/experiment_market_shrinkage.py`. Blend `p = (1-w)·model + w·market_devigged`.
With a **fixed pre-registered weight** (nothing fitted, so all 339 matches are
out-of-sample) every weight tested improves RPS significantly:

| w | RPS | vs pure model | z |
|---|---|---|---|
| 0.10 | 0.2031 | −0.0012 | −2.83 |
| 0.20 | 0.2021 | −0.0022 | −2.69 |
| 0.30 | 0.2012 | −0.0031 | −2.54 |
| 0.40 | 0.2004 | −0.0038 | −2.39 |

But a free walk-forward optimiser chooses **w ≈ 0.90** — at which point the published
numbers are essentially the bookmaker's, under our name, with the reasoning layer explaining
someone else's opinion. That is a product-identity decision, not a merge.

**Where the model actually loses** (339 matches, split by how far it sat from the market):

| disagreement | n | model RPS | market RPS | winner |
|---|---|---|---|---|
| smallest 25% | 84 | 0.2087 | 0.2071 | market |
| 25–50% | 85 | 0.1975 | 0.1970 | tied |
| 50–75% | 85 | **0.1824** | 0.1851 | **model** |
| largest 25% | 85 | 0.2286 | **0.2061** | market, badly |

The damage is concentrated in the wildest disagreements — the model beat the market on only
33 of those 85. Mild disagreements are where it earns its keep. So **disagreement-gated
shrinkage** (shrink hard only when far from the market, leave moderate disagreements alone)
is likely better than a flat weight, and preserves the calls that make the product
interesting. Worth testing before shipping either.

If adopted, two conditions: **disclose it on the calibration page** (honesty contract), and
**blend at the λ level, not post-hoc on 1X2** — CLAUDE.md's hard rule is that all three
markets are summed from one scoreline matrix, and patching 1X2 afterwards silently breaks it.

### 1b. Disagreement-gated shrinkage — TESTED AND REJECTED 2026-09-08

`scripts/experiment_gated_shrinkage.py`. The hypothesis, from the bucket table above: shrink
only when far from the market, leave moderate disagreements alone. It was a good story and
the data does not support it.

Eight pre-registered gates, all 339 matches out-of-sample:

| variant | RPS | vs pure | z |
|---|---|---|---|
| pure model | 0.2043 | — | — |
| **flat w=0.20** | **0.2021** | −0.0022 | **−2.69** |
| gated (best of 8: lo=0.30 hi=0.50 w=1.0) | 0.2027 | −0.0016 | −0.89 |
| market only | 0.1988 | | |

**No gate came close.** Best z is −0.89 against a bar of ~2.7 for a grid of eight — it does
not even clear 1.96. Gating is also no better than the flat weight (z +0.44 to +1.66, i.e.
mildly worse). The reason is arithmetic: a gate only touches the ~25% of matches that
disagree wildly, so a real per-match gain there is diluted to nothing in the aggregate, while
a flat weight's small nudge on all 339 accumulates into significance.

The calibration side looked encouraging — among picks rated >=70%, the realised-minus-claimed
gap was −0.2% gated vs −2.7% pure and +3.7% flat — but that rests on **32–34 picks**, where
one match moves the number by 3 points. It is not evidence.

**Conclusion: neither variant ships.** Flat shrinkage is statistically real but worth 0.0022
RPS, which no user can perceive, in exchange for every published probability being one-fifth
bookmaker, a permanent odds dependency, and a disclosure that cannot be un-said. Gated
shrinkage is unproven. The model stays entirely our own.

**Still open:** every slip tier lands below its own claim (Call of the Day 72% vs 81%,
Banker 60/66, 3x 29/35, 5x 12/26). Market shrinkage is not the fix — the 1X2 calibration gap
is only −2.7% on 34 picks. The cause is more likely mild per-leg overconfidence compounding
across legs. Revisit with a larger settled record before acting.

### 6. Platt recalibration — tested and rejected 2026-09-07

`scripts/evaluate_platt.py` on the current record: six of eight competitions were skipped for
too little test data, and of the two that fitted, recalibration **still failed to beat the
base rate**. Champions League got far worse (Brier 0.225 → 0.408); only Brazil improved, and
only marginally. Shipping it would have been adopting a change on expectation rather than
evidence. **Revisit when each competition has a few hundred more finished matches** — the
mechanism is sound, the sample is not.

**Rejected, permanently:** selecting legs or predictions to "beat" the market's implied
rates (value betting) — see `ROADMAP.md` §3.1. Accuracy is improved by better information,
never by inflating confidence.
