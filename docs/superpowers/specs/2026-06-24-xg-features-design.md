# xG Features — Design (FBref/StatsBomb expected goals → stronger Dixon–Coles)

**Date:** 2026-06-24
**Status:** Design approved; spec for review. Part experiment (does xG raise resolution?), part
engineering build (a second data source + ingestion). Deliverable is a per-competition ship-or-stop
decision backed by out-of-fold evidence, plus the ingestion apparatus regardless of outcome.
**Owner:** model/ (ingest + per-competition scoreline model + eval gate)

---

## 1. Hypothesis (pre-registered)

Actual goals are a noisy estimate of a team's true scoring rate (a 0.2-xG fluke counts the same as
a clear chance). **xG is lower-variance**, so attack/defence strengths estimated from a goals↔xG
blend should predict the goal markets better out-of-fold than strengths from goals alone — where the
bivariate-Poisson / negative-binomial experiment (`2026-06-22-...`) showed free football-data.org
data is at its resolution floor. xG is *better data*, the real lever, not a fancier distribution.

Falsifiable. We adopt a per-competition blend weight `w` **only** if it clears the §6 decision rule
out-of-fold; competitions where xG doesn't help stay on today's goal-only model. A wholly negative
result is valid and publishable — and the ingestion apparatus is kept either way.

## 2. What changes, and what does not

- **Unchanged:** batch architecture (Python writes Supabase, web only reads), per-competition models,
  all markets derived by summing the exact-score matrix, the honesty contract (calibrated
  probabilities + honest track record, never tips), and the leak-free walk-forward as the only gate.
- **New:** a second data source (FBref/StatsBomb xG), a `match_xg` table, a team-ID crosswalk, and a
  new `ScorelineFitter` arm that blends goals and xG when estimating strengths.

## 3. Data source & coverage

**FBref (StatsBomb xG)**, targeting all 12 free competitions. FBref publishes per-match xG in each
competition-season **match-log page** (one page lists every fixture with `xG_home`, `xG_away`, date,
and team names) — so backfill is ≈ 36 pages (3 seasons × 12 comps), cheap even when throttled.

Caveats (honest up front): internationals (WC/EC) and some long-tail leagues have sparse or
cold-start xG on FBref — those matches simply fall back to goals (effective `w=0`). FBref scraping is
ToS-sensitive: polite spacing, on-disk caching during dev, attribution.

## 4. Architecture & data flow

```
FBref season match-log pages ──(throttled scraper, ≥6s, 429-backoff)──▶ parsed rows
                                   (date, home_name, away_name, xg_home, xg_away)
                                          │ map names → our team_id via persisted crosswalk
                                          │ join to matches on (competition_id, home_team_id,
                                          │                      away_team_id, utc_date ±1 day)
                                          ▼
                                 match_xg  (PK = our match_id)   ← idempotent upsert
                                          │
            xG-blend Dixon–Coles fitter ◀─┘   (new ScorelineFitter; reuses walk_forward)
                                          │
        pre-registered w-sweep gate (per competition) ──▶ chosen w per competition ──▶ run_predict
```

**Leak discipline:** xG is a post-match statistic of *past* matches. The fitter only ever sees
training matches (strictly before the predicted date) through the existing `walk_forward` temporal
cut, so there is no new leak surface. The xG fitter is just another `ScorelineFitter`, so the same
leak-free gate machinery from the totals experiment applies unchanged.

## 5. Components (each an isolated, testable unit)

1. **`ingest/fbref.py`** — a throttled HTTP client reusing the token-bucket / 429-backoff discipline
   of the football-data client (≥6s spacing), plus a **pure HTML-table parser** (`parse_match_log`)
   that turns a saved match-log page into `[(season, date, home_name, away_name, xg_home, xg_away)]`.
   The parser is unit-tested against a checked-in HTML fixture so it never silently drifts.

2. **Team crosswalk** — `scripts/build_xg_crosswalk.py` fetches FBref squad names per competition,
   fuzzy-matches them to our `teams` table, and writes a **proposed** crosswalk. A human verifies it
   once. Persisted as a checked-in CSV **`model/data/fbref_team_xref.csv`**
   (`football_data_id, fbref_name, competition_id`) — auditable in `git diff`. A loader
   (`ingest/crosswalk.py`) reads the verified file; unknown FBref squads raise rather than guess.

3. **`scripts/run_ingest_xg.py`** — for each competition-season: scrape → map names via crosswalk →
   join each FBref row to our `matches` row by `(competition_id, home_team_id, away_team_id,
   utc_date ±1 day)` → upsert into `match_xg`. **Every unmatched FBref row is logged** (count +
   sample) so mapping gaps are loud, never silent. Idempotent on `match_id`.

4. **Schema — migration `0009_match_xg.sql`:**
   ```sql
   create table if not exists match_xg (
     match_id   integer primary key references matches(id),
     xg_home    double precision not null,
     xg_away    double precision not null,
     source     text not null default 'fbref',
     fetched_at timestamptz not null default now()
   );
   alter table match_xg enable row level security;
   create policy "anon read match_xg" on match_xg for select to anon using (true);
   ```
   A separate table (not columns on `matches`) keeps the football-data mirror clean and decouples the
   xG source. anon-read so the web *could* later surface xG (out of scope now).

5. **xG-blend fitter — `model/xg_blend.py`** (satisfies `ScorelineModel`/`ScorelineFitter`). Per
   training match, blend the **target** each side is fit on:
   `t = w·xG + (1−w)·goals` (a match with no xG falls back to its goals — effective `w=0`).
   Fit attack/defence/home-advantage by the **same recency-weighted Poisson likelihood** with `t` in
   place of integer goals (`t·log λ − λ` is valid for continuous `t`, a quasi-Poisson). The τ
   low-score correction and ρ are fit on **actual integer goals** (they describe real scorelines),
   then the predictive score matrix is built from the xG-blended λ/μ plus that ρ.
   **`w=0` reproduces `DixonColesModel` exactly** — a unit-test regression proof and the nested
   control. `w` is a per-competition hyperparameter chosen by the gate.

6. **Experiment harness — `scripts/experiment_xg.py`** — mirrors `experiment_totals.py`. Sweeps
   `w ∈ {0, 0.25, 0.5, 0.75, 1.0}` per competition through `backtest_competition(fitter=…)`, prints
   per-competition RPS + O/U + BTTS Brier vs the `w=0` control, and applies §6 directly.

## 6. Decision rule (fixed now, applied after)

Per competition, measured out-of-fold via walk-forward:

1. **Adopt the best `w>0`** for a competition **only if** it beats the `w=0` control on 1X2 **RPS**
   by more than a noise margin (**≥ 0.001** competition-weighted improvement) **and** does **not**
   worsen the O/U 2.5 or BTTS **Brier** (tolerance **+0.0005** each).
2. Otherwise keep `w=0` (today's goal model) for that competition.
3. The chosen `w` per competition is written to a config the predictor reads
   (`model/data/xg_weights.json`). A competition staying at `w=0` is a documented result, not a
   failure.

If **no** competition clears, we ship no model change: record the negative result in §10, keep the
ingestion apparatus (xG is still available for future reasoning/features), and close this line.

## 7. Implementation phases (each independently testable)

1. **Schema + scraper/parser.** Migration `0009_match_xg.sql`; `ingest/fbref.py` client + pure
   `parse_match_log`; parser unit-tested on a checked-in HTML fixture.
2. **Crosswalk + ingest job.** `build_xg_crosswalk.py` (auto-propose) → human verify → persist
   `fbref_team_xref.csv`; `crosswalk.py` loader; `run_ingest_xg.py` (map + join + upsert) with
   unmatched-row reporting. Backfill 3 seasons; verify `match_xg` coverage per competition.
3. **xG-blend fitter.** `model/xg_blend.py` + tests: `w=0` reproduces Dixon–Coles bit-for-bit
   (regression); blend shifts strengths toward xG as `w→1`; missing-xG matches fall back; markets
   derive and sum to 1.
4. **Experiment + gate.** `experiment_xg.py` w-sweep; run it; record the per-competition verdict and
   chosen `w` into §10 and `xg_weights.json`.
5. **Wire to production (only if any competition clears).** `run_predict` loads `xg_weights.json` and
   uses the xG-blend fitter at each competition's `w` (matches without xG fall back); re-predict.
   Else: documented stop.

## 8. Risks & honest caveats

- **Silent ID mismatch** is the top risk (corrupts the model and the public record). Mitigated by the
  verified, git-auditable crosswalk + loud unmatched-row logging + the `w=0` nested control (if xG is
  wired to the wrong team, the gate will show no improvement, not a false win).
- **Scraping fragility / ToS** — FBref HTML can change and rate-limits; mitigated by the fixture-
  tested parser, throttling + 429 backoff, on-disk caching, and the weekly incremental refresh being
  a single page per competition.
- **xG overcorrection** — pure xG (`w=1`) discards real finishing signal; the blend and the per-
  competition gate guard against shipping a worse model. The control cannot lose by construction.
- **Coverage gaps** — internationals / long-tail leagues fall back to goals automatically.
- **Scope creep** — hard cap: one blend knob `w`, no per-team dispersion, no ML scoreline model, no
  shot-level modelling. xG in the *reasoning* layer is explicitly out of scope (§9).

## 9. Out of scope

- Shipping any model change before the §6 rule is met per competition.
- Changing the 1X2 methodology, the strength model's structure, time-decay, or the cold-start ridge.
- Surfacing xG in the web UI or the Claude reasoning layer (possible follow-ups, separate specs).
- Live/in-play xG; shot-level or possession models.

## 10. Findings (filled in after Phase 4)
_TBD — the per-competition w-sweep table, which competitions adopt w>0, and ship-or-stop._

## 11. Ongoing operation

After backfill, a **weekly incremental** xG scrape (one current-season match-log page per
competition) keeps `match_xg` fresh; xG for a match appears within ~a day, so weekly is ample. Folds
into the existing GitHub Actions cron (alongside the Monday backtest). The daily predict run reads
`xg_weights.json` and the latest `match_xg`; no change to the web app.
