# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this project is

**Bet-spur / PitchOdds** — a transparent, pre-match football prediction app. For upcoming
fixtures across the 12 free competitions on football-data.org, it shows calibrated
probabilities for three markets (1X2, Over/Under 2.5, Both-Teams-To-Score), the most likely
scorelines, and a short AI-written explanation, backed by a public calibration record. The
product value is **shown reasoning + an honest track record**, not a claim to beat bookmakers.

### Authoritative specs — read before building
- **`docs/PRD.md`** — product requirements (scope, goals/non-goals, the "honesty contract",
  roadmap).
- **`docs/ROADMAP.md`** — the living feature backlog and decision log: what's adopted next,
  what's monitored pending evidence, and the **standing rejections** (value bets, affiliates,
  tipster framing) with the evidence behind them — check it before proposing or accepting
  feature ideas.
- **`docs/HANDOVER.md`** — the engineering handover. Contains the full Dixon–Coles math, the
  Postgres/Supabase DDL, the football-data.org integration spec, the backtest harness, the
  reasoning-layer rules, and the **phased build order with acceptance criteria**. **This is the
  source of truth for how to implement the model and schema — defer to it over anything
  summarized here.**

## Repo layout

A monorepo with three top-level workspaces (decided 2026-06-20):

```
/
├── CLAUDE.md, AGENTS.md, docs/   # guidance + specs (PRD.md, HANDOVER.md)
├── web/                          # Next.js App Router app (default scaffold so far)
├── model/                        # Python package — ingest, model, reasoning, eval
└── supabase/migrations/          # SQL DDL, applied via the Supabase CLI
```

**Vercel root directory is `web/`.** The `web/` app is still the default Next.js scaffold
(`app/layout.tsx`, `app/page.tsx`, `app/globals.css`) — none of the prediction product UI is
built yet. `model/` and `supabase/` hold the ingestion + model jobs.

Build in the **phase order** from the handover (§10) — Phase 0 Foundation → Phase 1 Model →
Phase 2 Evaluation (gate) → Phase 3 Reasoning → Phase 4 Frontend. **Do not skip phases**; each
has acceptance criteria.

**Progress:** Phase 0 (ingestion + schema) ✅, Phase 1 (Dixon–Coles fit → predictions) ✅,
Phase 2 (walk-forward backtest gate, `model/src/pitchodds/eval/`) ✅, and Phase 3 (Claude
reasoning layer, `model/src/pitchodds/reasoning/`) ✅ are done and verified against the live
`pitchodds` DB — the model beats both naive baselines on RPS in all 10 evaluated competitions
(RPS ~0.18–0.23 vs base-rate ~0.23), and all 1,088 predictions carry a grounded Haiku-written
explanation that quotes the model's own numbers. **Next: Phase 4 — the Next.js frontend**
(`web/`): fixtures, match detail, results, and calibration pages reading from Supabase only.
Reasoning model is `claude-haiku-4-5`, overridable via the `REASONING_MODEL` env var.

## Architecture (big picture)

**Batch, not live** is the load-bearing principle. Scheduled Python jobs do all the heavy work
and write results into Supabase; the Next.js app only ever *reads* from Supabase. The web app
must **never** call football-data.org or run the model on a user request.

```
football-data.org ──(throttled Python ingest)──▶ Supabase (Postgres)
                                                     │  reads results
                       Dixon–Coles model (Python) ───┤  writes predictions
                       Claude reasoning (Python) ─────┤  writes reasoning text
                                                     │
                            Next.js (App Router) ─────┘  reads + renders only
```

- **Prediction engine** is a single per-competition **Dixon–Coles** model (time-decayed Poisson
  with low-score correction). It produces a full exact-scoreline matrix; all three markets are
  **derived by summing cells of that matrix**, not modelled separately. The LLM never produces
  probabilities — it only explains the numbers the model computed.
- **Data flow keys on football-data.org IDs** end-to-end, so ingestion is idempotent upsert.

## Hard rules (correctness-critical — from the handover §11)

- **Time-series discipline:** never fit the model on matches at/after the predicted date. A leak
  silently makes the backtest a lie. This is the single most important rule.
- **Per-competition models** — never pool leagues into one model.
- **Idempotent ingestion** — upsert on football-data IDs; re-running ingest must not duplicate,
  and finished results must overwrite the nulls of a previously-scheduled match.
- **Respect 10 req/min** — the football-data client must throttle (≥6s spacing / token bucket)
  and back off on HTTP 429.
- **Secrets boundary:** Python jobs use the Supabase **service-role** key; the browser uses the
  **anon** key under read-only RLS. Never ship the service-role key to the client.

## Commands

Web (Next.js) — run from `web/`:

```bash
npm run dev      # next dev — local dev server at http://localhost:3000
npm run build    # next build
npm start        # next start — serve the production build
npm run lint     # eslint (flat config in eslint.config.mjs)
```

Python model jobs — run from `model/` (managed with **uv**):

```bash
uv sync                            # install deps from pyproject.toml + uv.lock
uv run python scripts/run_ingest.py    # throttled ingest → Supabase
uv run python scripts/run_predict.py   # fit Dixon–Coles + write predictions
uv run python scripts/run_backtest.py  # walk-forward evaluation
uv run ruff check . && uv run black --check . && uv run pytest
```

Database — migrations in `supabase/migrations/`, applied via the **Supabase CLI**:

```bash
supabase db push                 # apply migrations to the linked project
```

## Stack notes

- **Next.js 16.2.9 + React 19 + TypeScript + Tailwind v4** (PostCSS plugin in
  `postcss.config.mjs`; no `tailwind.config` file — v4 is CSS-first). This is **not** the
  Next.js in your training data — see `AGENTS.md` and read `node_modules/next/dist/docs/`
  before writing framework code.
- TS path alias: `@/*` → `web/` root (`web/tsconfig.json`).
- Python side: 3.11+, `numpy`/`scipy`/`pandas` for the model, `anthropic` for reasoning,
  `httpx` for the football-data.org client; `ruff` + `black` + `pytest`, full type hints.
- **DB access (Python):** the official **`supabase-py`** client (`.upsert()` keyed on
  football-data IDs), using `SUPABASE_URL` + service-role key. Not psycopg/SQLAlchemy.
- Frontend reads Supabase from **Server Components**; type the DB rows.
