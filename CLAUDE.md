# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this project is

**Bet-spur / PitchOdds** — a transparent, pre-match football prediction app, live at
https://pitchodds.app (GitHub: `olaDmenace/pitch-odds`) and as an Expo iOS/Android app (on Google Play
since 2026-12-25; the link is `PLAY_STORE_URL` in `web/lib/seo.ts`). For
upcoming fixtures across the 12 free competitions on football-data.org, it shows calibrated
probabilities for three markets (1X2, Over/Under 2.5, Both-Teams-To-Score), the most likely
scorelines, and a short AI-written explanation, backed by a public calibration record.

**Positioning (owner decision, 2026-11-28):** a guide for bettors who want to bet sharper. This
supersedes the older "we are not a betting product" wording in PRD/ROADMAP. What the evidence
supports, and therefore what copy may claim: confident picks land often, every result is
scored in public, and the best bookmaker price is worth several points. What it does not
support: beating the market, guaranteed wins, or "value bet" picks (they lose in our own
walk-forward - see `docs/MODEL-CHANGELOG.md`). Never write those claims.

All handover phases (0–4) are complete. On top of them the product has grown: auth + a paid
Pro tier (Flutterwave on web in NGN with admin-set pricing; RevenueCat IAP on iOS and, since the 2026-12-28 OTA, Google Play Billing on Android - state in `docs/IAP-SETUP.md`), daily
slips / The Banker / Call of the Day, 3 free Pro passes per account, live scores + in-play
probabilities, The Mix, Telegram channels (public + members), push + weekly email digest, a
public read-only JSON API (`/api/v1`), and an admin dashboard.

### Specs — which doc answers what
- **`docs/PRD.md`** — scope, goals/non-goals, the "honesty contract".
- **`docs/ROADMAP.md`** — living backlog and decision log, including the **standing rejections**
  (value bets, affiliates, tipster framing) with their evidence. Check it before proposing or
  accepting a feature idea.
- **`docs/HANDOVER.md`** — the original engineering spec: Dixon–Coles math, base schema,
  football-data.org integration, backtest harness, reasoning-layer rules.
- **`docs/MODEL-CHANGELOG.md`** — what the model *actually ships today*, every change since the
  handover with its evidence, and the improvement queue. Where it and HANDOVER differ on the
  model, the changelog (and `shipconfig.py`) wins.
- **`docs/PRODUCT-DECISIONS.md`**, **`docs/MOBILE-PLAN.md`**, **`docs/STORE.md`**,
  **`docs/IAP-SETUP.md`** — owner-locked product decisions, the native-app plan, App Store review
  history and the standing rules that came out of it.
- `DEPLOY.md` and `supabase/README.md` are partly stale (they predate billing, the Edge
  Function, and most migrations) — trust the code and workflows over them.

## Repo layout

```
/
├── web/                  # Next.js App Router app — Vercel root directory is web/
├── mobile/               # Expo SDK 57 app (Expo Router), distributed via EAS
├── model/                # Python package `pitchodds` + job scripts (managed with uv)
├── supabase/migrations/  # numbered SQL migrations (NNNN_name.sql) — schema source of truth
├── supabase/functions/   # live-tick Edge Function (Deno/TypeScript)
└── .github/workflows/    # pipeline.yml, live.yml, weekly.yml, db.yml
```

## Commands

Web — run from `web/`:

```bash
npm run dev                          # next dev at http://localhost:3000 (needs web/.env.local)
npm run build
npm run lint                         # eslint (flat config)
npm test                             # vitest — unit tests are lib/**/*.test.ts only
npx vitest run lib/mix.test.ts       # a single test file
npx vitest run -t "name of test"     # a single test by name
npm run test:e2e                     # playwright smoke tests; builds + starts the prod server itself
```

Python jobs — run from `model/` (reads the repo-root `.env`):

```bash
uv sync
uv run pytest                                        # all tests
uv run pytest tests/test_dixon_coles.py              # one file
uv run pytest tests/test_dixon_coles.py::test_name   # one test
uv run ruff check . && uv run black --check .        # line length 100
uv run python scripts/run_ingest.py                  # throttled ingest → Supabase
uv run python scripts/run_predict.py                 # fit + write predictions
uv run python scripts/run_backtest.py                # walk-forward evaluation
```

The job scripts write to the **live** Supabase project using the service-role key — there is
no separate dev database. Several take a subcommand (`build_slips.py build|settle`,
`post_telegram.py [results|slips|slips_results|kickoff]`, `send_push.py ...`); see
`.github/workflows/pipeline.yml` for the order they run in production.

Mobile — run from `mobile/`: `npm start` (Expo dev server), `npm run ios` / `npm run android`.
Builds and OTA go through EAS (`eas.json`: channels `preview` and `production`).

Database: add a new `supabase/migrations/NNNN_name.sql`, then apply with `supabase db push`,
the Supabase MCP server (`.mcp.json`), or the manual `db` workflow (applies one committed
migration file by name).

## Architecture

**Batch, not live** is the load-bearing principle. Scheduled jobs do the heavy work and write
results into Supabase; the web and mobile apps render what is already there. Neither app may
call football-data.org / odds providers or run the model on a user request.

```
football-data.org, Understat xG, odds-api.io
        │  GitHub Actions cron (model/scripts/*)
        ▼
   Supabase (Postgres + RLS) ◀── pg_cron → live-tick Edge Function (every 5 min)
        │
        ├── web/ (Server Components, ISR)  ──▶  /api/v1 (public, CDN-cached JSON)
        └── mobile/ (reads /api/v1 + Supabase anon/auth)
```

### Scheduling (who runs what, when)
- **`pipeline.yml`** — daily full run: ingest → xG/scorers refresh → score → odds capture →
  predict → build slips → reasoning → reconcile subscriptions → tournament sim → push/Telegram →
  Vercel deploy hook. A 2-hourly `refresh` job only ingests results, scores, and settles slips,
  and **self-heals** by dispatching the full pipeline if the daily run never fired. Most steps
  are deliberately best-effort (`|| echo ...`) so a cosmetic failure never blocks predictions;
  preserve that when adding steps. A failed run opens a `pipeline-failure` issue.
  **One full run a day:** the `gate` job stands a *scheduled* full run down when today's
  `model_runs` row already exists (GitHub's cron often arrives hours after the 06:00 heal has
  done the day's run); a dispatch always runs in full. `run_reasoning.py` stops calling
  Anthropic at the first account error and exits 3 when the balance is empty, which the
  workflow reports as a warning, not a failed run.
- **Live path** — GitHub's cron proved unreliable, so the time-critical clock is Supabase
  `pg_cron` → `supabase/functions/live-tick` (migration 0030; config in Vault via
  `get_config`, migration 0031). It updates `live_state`/`live_probs`, closes finished matches,
  and dispatches `live.yml` only when something finished (scoring, slip settlement, receipts).
  It also carries the daily self-heal (`daily.ts`): past 06:00 UTC with no `model_runs` row today (the cron is 04:47 UTC; slips are due before 09:00 in Nigeria),
  it dispatches `pipeline.yml`, at most hourly and four times a day. Deploy the function with
  `npx supabase functions deploy live-tick --project-ref cakudffxumjeqfefhtme --no-verify-jwt`
  (it authenticates by `x-tick-secret`, not a JWT).
- **`weekly.yml`** — Monday email digest + `pg_dump` backup artifact. `live-tick` dispatches it
  from Monday 08:00 UTC (`weekly.ts`); GitHub's cron is the fallback. `send_digest.py` claims the
  week in `ops_state` before the first email, so two runs never send two digests.
- The in-play maths exists twice: `model/src/pitchodds/inplay.py` and a TypeScript port inside
  the Edge Function. **Change one, change the other.**
- Scoring and slip settlement also exist twice, so the public record does not depend on
  GitHub: `eval/scoring.py` + `slips.py`, and `supabase/functions/live-tick/postmatch.ts`
  (runs when a match closes and hourly). `model/tests/fixtures/postmatch_parity.json` is the
  contract; `tests/test_postmatch_parity.py` and `postmatch.test.ts` (run with `node --test`)
  both check against it. A new slip market needs a branch in both, and in every leg label
  (`web/lib/slipLabel.ts`, `mobile/lib/slips.ts`, `post_telegram.py`).
- **Void legs** (owner, 2026-12-07; `docs/ROADMAP.md` §1.3f): a leg whose match is not played
  (postponed, cancelled, awarded, moved by more than 24 h, or suspended for 24 h) is `void`,
  and the slip settles on the legs that were played, with `combined_odds` and `model_prob`
  restated over them. A slip with no leg played is `void`. Anything that counts slips or
  legs must treat `void` as neither a win nor a loss.

### Model (`model/src/pitchodds/`)
- One **Dixon–Coles** model per competition (time-decayed Poisson with low-score correction)
  produces a full exact-scoreline matrix; all three markets are **derived by summing cells of
  that matrix**, never modelled separately. The LLM never produces probabilities.
- **`model/shipconfig.py` is the single source of truth for how a competition is fit.** Both
  `run_predict` (what users see) and `run_backtest` (the public calibration page) derive their
  fit kwargs from it, so the track record always describes the shipped model. Don't put fit
  settings anywhere else. Tuned values live in `model/data/*.json` (e.g. `xi_weights.json`).
- **Market blend:** where bookmaker prices exist for a fixture, `run_predict` mixes the model's
  expected goals with the market's, 80% market since 2026-12-05 (`model/market.py`, weight in `shipconfig.MARKET_BLEND_W`,
  off with `PITCHODDS_MARKET_BLEND_W=0`) and rebuilds the matrix. The backtest still measures
  the pure model; the live record measures what shipped.
- **Model changes are evidence-gated:** each ships only after a leak-free walk-forward
  (`scripts/experiment_*.py`) shows it wins, one change at a time, and is recorded in
  `docs/MODEL-CHANGELOG.md` — including negative results, so rejected ideas aren't re-run.
- Convention: pure logic lives in `src/pitchodds/` and is unit-tested (`slips.py`, `inplay.py`,
  `live.py`, `eval/`); `scripts/` do the I/O.
- Reasoning (`reasoning/`): Haiku explains numbers from `facts.py`; `reuse.py` carries an old
  explanation forward only if every quotable number is unchanged at display precision. Model
  id defaults to `claude-haiku-4-5`, overridable via `REASONING_MODEL`.
- Slips (`slips.py`): legs are always the model's most likely outcome, one leg per match, and
  every slip is settled publicly (a leg whose match is not played is void, see Scheduling). A match appears in at most two of a day's slips (`MAX_SLIPS_PER_MATCH`, `docs/ROADMAP.md` §1.3h). Tier constants and their rationale are in the module header.

### Web (`web/`)
- Public pages are Server Components, statically rendered with ISR (`export const revalidate`,
  30 min–1 h) and kept **cookie-free** so they stay cacheable. Data goes through
  `lib/queries.ts`. PostgREST silently caps reads at 1000 rows — use the `pageAll` helper for
  any multi-row read, and select explicit columns in list views (egress matters on the free tier).
- Four Supabase clients, not interchangeable:
  `lib/supabase.ts` (anon, public reads) · `lib/supabaseAuth.ts` (cookie session, RLS as the
  user) · `lib/supabaseBrowser.ts` (client components) · `lib/supabaseService.ts` (service
  role, **server-only**, used by billing/admin/account route handlers).
- Pro entitlement is decided in the database: the `is_pro()` RPC (`lib/entitlement.ts`) is the
  single source of truth for web and mobile. Pending slips are gated by RLS on `is_pro()`
  (settled ones are public); bookmaker odds are only UI-gated. Non-members see the shape of pending slips
  (never the legs) through `slip_teasers()`; the Top calls shortlist (`/top`), the board's
  "Most confident" sort and Mix sets above two matches are UI-gated Pro features
  (`docs/ROADMAP.md` §1.3i).
- Billing: `lib/billing.ts` activates a subscription only after verifying the transaction
  against the Flutterwave API — shared by the webhook and the checkout redirect.
  `api/billing/revenuecat` handles iOS and Google Play purchases (`provider` 'apple' / 'google'); `scripts/reconcile_subscriptions.py` is the
  daily safety net.
- `middleware.ts` only refreshes the auth cookie (and handles `?code=` / `?ref=` on `/`); it
  skips work entirely for visitors without an `sb-` cookie.
- `/api/v1/*` is a public, CORS-open, CDN-cached read API (`lib/api.ts`); the mobile app
  depends on its response shapes.

### Mobile (`mobile/`)
- Fully native Expo Router app; reads `https://pitchodds.app/api/v1` for fixtures/matches and
  Supabase (anon + the same Auth) for the rest. Read the versioned Expo docs
  (https://docs.expo.dev/versions/v57.0.0/) before writing code — see `mobile/AGENTS.md`.
- OTA updates reach binaries built before a native module existed, so native-module use must
  degrade gracefully (see the guarded `require` in `lib/iap.ts`).
- Usage counts: `lib/track.ts` posts anonymous events to `/api/track/app` (table `app_usage`,
  admin → Audience). No ids that survive a restart, no free text; rules and the two store
  declarations it depends on are in `docs/ANALYTICS.md`, "In-app usage".
- Store posture is "sports statistics/information", never betting advice; `docs/STORE.md`
  records what each App Review rejection required. Membership must be purchasable in-app
  without an account (anonymous StoreKit receipt, `lib/pro.ts`).

## Hard rules (correctness-critical)

- **Time-series discipline:** never fit the model on matches at/after the predicted date. A leak
  silently makes the backtest a lie. This is the single most important rule.
- **Predictions are never written after kickoff** — a missed fixture stays a visible no-call.
- **Per-competition models** — never pool leagues into one model.
- **Idempotent ingestion** — upsert on football-data.org IDs (they are our primary keys);
  re-running must not duplicate, and finished results must overwrite a scheduled match's nulls.
- **Respect 10 req/min** — the football-data client throttles (≥6s spacing) and backs off on 429.
- **Secrets boundary:** the service-role key is used by Python jobs, the Edge Function, and
  server-only web route handlers. It must never carry a `NEXT_PUBLIC_` prefix or be imported
  from a client component. Browsers and the mobile app use the anon key under RLS.
- **Honesty contract:** every miss stays on the public record; no value-bet picks, no
  affiliate links, no guaranteed-win claims; no provider branding on the site. Bookmaker odds
  are context: the best price in a snapshot may be highlighted (`BookmakerOdds.tsx`), but
  never linked to a bookmaker. Keep the "not betting advice" / "18+" lines (store compliance).
  One exception (owner, 2026-12-02): labelled sponsored articles under `/sponsored`, web only.
  Their rules are in `docs/ROADMAP.md` §3.2a and enforced by `web/lib/sponsored.ts`.

## Stack notes

- **Next.js 16.2.9 + React 19 + TypeScript + Tailwind v4** (CSS-first, no `tailwind.config`).
  This is **not** the Next.js in your training data — read `node_modules/next/dist/docs/`
  before writing framework code. TS path alias `@/*` → `web/` root.
- Python 3.11+, `numpy`/`scipy` for the model (no pandas), `anthropic` for reasoning, `httpx`
  for HTTP, and the official **`supabase-py`** client for DB access (not psycopg/SQLAlchemy).
  `ruff` + `black` + `pytest`, full type hints.
