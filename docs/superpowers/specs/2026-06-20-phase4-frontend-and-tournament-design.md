# Phase 4 — Frontend + Tournament Simulator — Design Spec

**Date:** 2026-06-20 · **Status:** approved (brainstorm) · **Owner:** Olayinka

Builds the user-facing product (HANDOVER §9) **and** a generic tournament-outcome
simulator. The batch pipeline (ingest → fit → predict → reason) is done and has
populated Supabase; this phase reads that data and adds one new model job + table.

---

## 1. Goals & non-goals

**Goals**
- Ship the four product surfaces from HANDOVER §9 + PRD §6: fixtures, match detail,
  results/track-record, calibration.
- Add a **competition-format-aware tournament simulator**: for knockout/group
  competitions, a Monte Carlo simulation gives each team's odds to advance / reach the
  final / win the trophy. Applies to **Champions League, World Cup, European Championship**
  today and to any future cup with zero code change (format-driven, not hardcoded).
- Visual identity: the **"Kinetic"** direction — bold grotesk type, dark-first with a light
  theme, lime/blue/red 1X2 triad, real motion. Deliberately not a component-library look.

**Non-goals (unchanged from PRD)**
- No accounts, payments, notifications. No live/in-play. No betting/staking advice, no odds.
- No claim to beat bookmakers. The product value is **shown reasoning + an honest record**.

---

## 2. Visual design system ("Kinetic")

- **Type:** display = **Bricolage Grotesque** (700–800), text/UI = **Space Grotesk**.
  Self-hosted via `next/font` (no FOUT, no external request at runtime).
- **Color tokens** (CSS variables on `:root[data-theme]`), dark default + light:
  - Triad: `--home` lime (`#c6f135` dark / `#b6e418` light), `--draw` blue
    (`#4f86ff` / `#2f6fed`), `--away` red (`#ff5a4d` / `#e23b2e`). Home always reads as the
    brand accent; away team names tint red; draw is the cool neutral middle.
  - Surfaces/ink/muted/border tokens per theme (values in the approved mockups).
- **Theme toggle:** dark default; client toggle flips `data-theme`, persisted in a **cookie**
  so the server renders the correct theme on first paint (no flash). All components consume
  tokens only — never hardcoded colors.
- **Motion:** probability bars `scaleX` grow-in on load, chips/cards staggered fade-up, tab
  panels fade on switch. Respect `prefers-reduced-motion`.
- **Charts are hand-built SVG** (reliability diagram, score heatmap, bars). No chart library.

Reference mockups live in `.superpowers/brainstorm/` (gitignored): `directions.html`,
`match-kinetic.html`, `pages.html`.

---

## 3. Architecture

- **Next.js 16 App Router + React 19 + TypeScript + Tailwind v4.** This is not the Next.js
  in training data — read `node_modules/next/dist/docs/` before writing framework code
  (AGENTS.md).
- **Read-only, Supabase-only.** Pages are **Server Components** that read Supabase with the
  **anon key under read-only RLS**. The web app NEVER calls football-data.org or runs the
  model (HANDOVER hard rule). A typed Supabase client in `web/lib/supabase.ts`; DB row types
  in `web/lib/types.ts`.
- **Rendering:** static/ISR where possible; data refreshes a few times daily, so revalidate
  on an interval (e.g. `revalidate = 1800`). No client-side data fetching for core content.
- **Layout:** shared top bar (wordmark, nav: Fixtures · Results · Calibration · plus
  per-tournament entries when present, theme toggle) + footer with the honesty line.

---

## 4. Pages

All numbers come straight from the `predictions` / `tournament_sim` rows; the UI never
computes probabilities.

1. **`/` Fixtures** — upcoming matches grouped by competition then date. Each row: teams
   (away tinted), mini 1X2 bar, the lean, O2.5/BTTS chips, kickoff; links to match detail.
   Cold-start competitions (`< MIN_FINISHED`) show a low-confidence flag.
2. **`/match/[id]` Match detail** — headline, animated 1X2 bar, O/U + BTTS market cards, then
   a **tab bar**: Head-to-head (default) · Scorelines (top-5 tiles + exact-score heatmap,
   framed low-confidence) · Form (last-5 W/D/L) · The model (the reasoning paragraph,
   attributed to the model's numbers).
3. **`/results` Track record** — resolved predictions vs actual outcomes with ✓/✕ and "we
   said X%", plus headline stats (RPS vs base-rate, favourite hit-rate). Framed around
   **calibration, not profit**. (Populates as upcoming fixtures finish; until then, shows the
   backtest-derived record with a clear "from walk-forward backtest" label.)
4. **`/calibration` Calibration** — reliability diagram (perfect-calibration diagonal + our
   binned curve) per competition + a metrics table (RPS/Brier/log-loss vs baselines). Data
   from the backtest harness output.
5. **`/competition/[code]` Competition view (format-aware)** —
   - **League format:** standings-style fixtures list for that competition.
   - **Tournament format (CL/WC/EC/…):** the **simulator surface** — each team's title /
     finalist / advancement odds (Kinetic bars), the bracket, and group qualification odds,
     under a prominent **low-confidence / early-tournament** banner.

---

## 5. Tournament simulator (new backend feature)

The honest reality: tournament odds are our **weakest** output (thin free-tier history,
national/elite-club teams with tiny per-competition samples). The surface leads with that
uncertainty — it is a *transparency* feature, not a confident predictor. We keep the
per-competition discipline (no pooling).

**5.1 Ingestion extension.** football-data match objects carry `stage` (e.g. GROUP_STAGE,
LAST_16, FINAL) and `group`. Our `matches` table lacks these. Add a migration
(`0002_match_stage.sql`) adding `stage text` and `group text`; extend the mapper/loaders to
populate them. Needed to know the bracket/group structure.

**5.2 Simulator (`model/src/pitchodds/model/tournament.py`).** Pure, testable:
- Input: the fitted match model's probabilities for *remaining* fixtures + current
  results/standings.
- Simulate N iterations (e.g. 10k): group matches → standings via points (3/1/0) with
  GD→goals tie-breaks (**approximate**, stated openly) → qualifiers → single-elimination
  knockout, drawing each match outcome from the model's score matrix; ties in knockout
  resolved by splitting the draw mass ~50/50 (penalties).
- Output: per-team `p_advance`, `p_final`, `p_winner` (+ group-qualification odds).
- Format detection drives whether a competition gets simulated at all.

**5.3 Schema + job.** New table `tournament_sim` (competition_id, model_run_id, run_at,
`probabilities` JSONB keyed by team_id, notes). `scripts/run_tournament.py` runs after
`run_predict.py` for each tournament-format competition. Idempotent per (competition, run).

**5.4 Tests.** Deterministic checks with a seeded/fixed-probability fixture: a dominant team's
`p_winner` exceeds a weak team's; all per-stage probabilities ∈ [0,1] and group-advance
counts are internally consistent; a 2-team mini-bracket gives the favourite ≈ its match win
prob.

---

## 6. Honesty-contract UI requirements (load-bearing)

- Never headline a single scoreline; always show the distribution/heatmap and label it
  low-confidence.
- Cold-start competitions and all tournament odds carry explicit low-confidence flags.
- Calibration/results pages state plainly: we beat naive baselines and sit *near* the market,
  not above it; success = calibration, not profit. No betting/staking language anywhere.

---

## 7. Build order

1. **Schema + ingest extension** — `0002_match_stage.sql`, mappers/loaders for `stage`/`group`,
   re-run ingest to backfill (idempotent).
2. **Tournament simulator** — `tournament.py` + tests, `tournament_sim` table,
   `run_tournament.py`; run for CL/WC/EC.
3. **Web foundation** — `web/lib/supabase.ts` + typed rows, fonts via `next/font`, theme
   tokens + cookie-persisted toggle, shared layout/top bar.
4. **Pages** — fixtures → match detail → results → calibration → competition/tournament view.
5. **Verify** — typed, Lighthouse-clean, no client-side calls to the API or model; manual
   pass against the live DB.

---

## 8. Testing

- **Python:** unit tests for the simulator and the stage/group mappers (extend the existing
  suite; ruff + black clean).
- **Web:** type-check + lint clean; the pages render against the live `pitchodds` DB; a manual
  QA pass (and/or the `/qa` skill) over each surface in dark and light.

---

## 9. Risks & open questions

- **Simulator fidelity:** real tie-breakers and bracket re-seeding are competition-specific;
  v1 uses standard, openly-approximate rules. Acceptable given the low-confidence framing;
  revisit if a competition's rules differ materially.
- **Data availability:** `stage`/`group` coverage varies by competition on the free tier;
  competitions lacking structure simply don't get a bracket (fall back to fixtures list).
- **Results page** has little resolved data until upcoming fixtures finish; we show the
  backtest record meanwhile, clearly labelled.
- **Tailwind v4 + Next 16** specifics — confirm against `node_modules/next/dist/docs/` before
  building.
