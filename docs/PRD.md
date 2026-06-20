# PRD — Football Match Prediction App (working name: *PitchOdds*)

**Owner:** Olayinka · **Status:** v1 scope locked · **Last updated:** 2026-06-19

---

## 1. One-liner

A transparent, pre-match football prediction app. For upcoming fixtures across the
12 free competitions on football-data.org, it shows calibrated probabilities for the
three core markets (1X2, Over/Under 2.5, Both-Teams-To-Score), the most likely
scorelines, and a short AI-written explanation of *why* — backed by a public,
honest track record.

This is a build-in-public product (PulseSignal-style transparency). The differentiator
is **shown reasoning + a public calibration record**, not a claim to beat bookmakers.

---

## 2. Goals & non-goals

### Goals (v1)
- Produce **well-calibrated** pre-match probabilities for 1X2, O/U 2.5, BTTS.
- Surface the full exact-scoreline distribution (top-N scorelines) as supporting detail.
- Generate a short, grounded **AI reasoning** paragraph per fixture.
- Keep a **public track record** (predictions vs. actual results, calibration metrics).
- Run cheaply on the free football-data.org tier + existing infra (Supabase, VPS).

### Non-goals (v1) — explicitly out
- Beating bookmaker closing lines / any ROI claim.
- Live / in-play prediction (free tier has delayed scores anyway).
- Betting, staking, or tipping advice. No "place this bet" framing.
- User accounts, payments, notifications.
- Competitions outside the free 12; odds; xG; detailed player stats.

---

## 3. The honesty contract (success criteria)

Success is defined as **calibration, not profit**. A prediction that says "55% home win"
should resolve to a home win ~55% of the time across many such predictions.

Primary metric: **Ranked Probability Score (RPS)** on 1X2 (the standard football metric).
Secondary: Brier score + log loss on each market; reliability diagrams.

The model is judged against baselines:
- Naive base rates (long-run home/draw/away frequencies).
- "Always home win."
- (Later, if odds are ever added) de-vigged bookmaker implied probabilities.

We expect the model to clearly beat the naive baselines and to land *near* the market —
not above it. The public track-record page states this plainly. This is the credibility
anchor for the whole product.

---

## 4. Users

- Football fans who want a reasoned, glanceable read on upcoming matches.
- The build-in-public / X audience (@olayinkafag) — transparency and the live track
  record are the share-worthy hook.

---

## 5. Scope — competitions

The 12 free football-data.org competitions: Premier League, La Liga, Bundesliga,
Serie A, Ligue 1, Champions League, Eredivisie, Primeira Liga, Championship,
Brazilian Série A, FIFA World Cup, European Championship.

Models are fit **per competition** (never mix leagues into one model).

---

## 6. Core features

1. **Fixtures view** — upcoming matches grouped by competition and date, each showing
   a compact prediction summary (1X2 bar, O/U lean, BTTS lean).
2. **Match detail** —
   - 1X2 / O/U 2.5 / BTTS probability bars.
   - Scoreline heatmap or top-5 most-likely scorelines (clearly framed as low-confidence).
   - Recent form (last 5: W/D/L) for both teams + head-to-head.
   - AI reasoning paragraph (2–4 sentences, grounded in the model's numbers).
3. **Results / track record** — past predictions vs. actual outcomes, with a running
   "we said X% and it happened" tally. This is the trust feature; don't cut it.
4. **Calibration page** — public RPS / Brier / reliability diagram per competition.

---

## 7. The prediction engine (functional summary)

A **Dixon–Coles** model (time-decayed Poisson goal model with a low-score correction),
fit per competition on historical results. For each fixture it produces a full matrix of
exact-scoreline probabilities. All three markets are **derived by summing cells** of that
matrix — they are not separate models:

- 1X2 → cells where home>away / home=away / home<away
- O/U 2.5 → cells where home+away ≥ 3 vs ≤ 2
- BTTS → cells where home≥1 **and** away≥1

The AI reasoning layer (Claude) *explains* these numbers and may flag qualitative factors;
it never generates the probabilities itself. Full math + implementation spec lives in
`HANDOVER.md`.

---

## 8. Data sources

- **football-data.org** (free tier): competitions, teams, fixtures, results, standings.
  Constraints: 10 requests/min, delayed scores, ~12 competitions, limited history.
- **Optional, later:** team-news / injuries feed for the reasoning layer only (scraped or
  via a news API). Not in v1.

---

## 9. Architecture (high level)

```
football-data.org ──(throttled ingest, Python)──▶ Supabase (Postgres)
                                                      │
                          Dixon–Coles model (Python) ─┤ reads results
                                                      │ writes predictions
                          Claude reasoning (Python) ──┤ writes reasoning text
                                                      │
                              Next.js (App Router) ───┘ reads predictions, renders
```

Key principle: **batch, not live.** Scheduled Python jobs ingest data, fit models, write
predictions + reasoning into Supabase a few times a day. The Next.js app only ever *reads*
from Supabase — it never calls football-data.org or the model on a user request. This
respects the 10 req/min limit and keeps the frontend fast.

Hosting: model/ingest jobs on the existing VPS (cron) or GitHub Actions scheduled
workflow; web on Vercel; data on Supabase.

---

## 10. Data model (summary — DDL in `HANDOVER.md`)

- `competitions` — the 12 leagues.
- `teams` — clubs/nations.
- `matches` — fixtures + results (status, kickoff, goals, matchday, season).
- `predictions` — one row per match per model run: market probabilities, λ/μ, full score
  matrix (JSONB), top scorelines, reasoning text.
- `model_runs` — fitted parameters + metadata per competition per run (versioning).

---

## 11. Evaluation & calibration

Mandatory backtesting harness before anything goes public:
- **Walk-forward** time-series evaluation — fit on past, predict the next round, roll
  forward. **Never** train on future matches.
- Metrics: RPS (1X2), Brier + log loss (all three markets), reliability diagrams.
- Compare against the baselines in §3.
- Tune hyperparameters (time-decay ξ, max goals K) on this harness.

The numbers this produces feed the public calibration page directly.

---

## 12. Roadmap / phasing

- **Phase 0 — Foundation:** repo scaffold, Supabase schema, throttled football-data.org
  ingestion (competitions → teams → matches), historical backfill.
- **Phase 1 — Model:** Dixon–Coles fit per competition → score matrix → derive 1X2 /
  O/U 2.5 / BTTS + top scorelines → write `predictions`.
- **Phase 2 — Evaluation:** walk-forward backtest + metrics + baselines. Gate: model must
  beat naive baselines on RPS before proceeding.
- **Phase 3 — Reasoning:** Claude layer writes grounded explanations into `predictions`.
- **Phase 4 — Frontend:** Next.js fixtures, match detail, results, calibration pages.

Each phase has acceptance criteria in `HANDOVER.md`.

---

## 13. Risks & constraints

- **Rate limit (10 req/min):** mandates batch ingestion + caching. Architectural, not optional.
- **Sparse free history:** free tier history may be thin; need ≥1 full season per competition
  (ideally 2–3) for stable estimates. Cold-start leagues will have weak early predictions —
  flag low-confidence in UI.
- **Exact-score weakness:** never headline a single scoreline; show distribution.
- **No edge vs. market:** stated openly; product value is reasoning + transparency.
- **LLM cost/hallucination:** reasoning layer must be constrained to the model's numbers,
  low temperature, and must not invent stats. Use a cheap model (Haiku) to control cost.

---

## 14. Future (post-v1)

- Odds integration (paid add-on) → enables proper market-benchmarked calibration.
- xG features via FBref/Understat (scrape) for a stronger model.
- Team-news/injury signals in the reasoning layer.
- More competitions (paid tier).
- Accounts, fixture alerts, weekly digest for the build-in-public audience.
