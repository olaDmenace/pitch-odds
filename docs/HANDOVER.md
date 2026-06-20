# HANDOVER.md — Build Handover: Football Match Prediction App

This is the engineering handover for Claude Code. Read `PRD.md` (same folder) for product context.
Build in the phase order in §10. Each phase has acceptance criteria — do not skip ahead.

**Owner is a senior frontend engineer (TS/React/Next expert) but is NOT a data scientist.**
The Python model is yours to implement correctly and to explain in comments. Be precise and
well-documented in `model/`. The owner will review the TS frontend closely and the Python
loosely — so the Python must be self-explanatory and correct by construction.

---

## 1. Tech stack

| Layer | Choice |
|---|---|
| Data + model + reasoning | **Python 3.11+** (`numpy`, `scipy`, `pandas`, `anthropic`, `supabase` or `psycopg`/SQLAlchemy, `httpx`) |
| Database | **Supabase (Postgres)** |
| Frontend | **Next.js (App Router) + TypeScript + Tailwind** |
| Scheduling | VPS cron **or** GitHub Actions scheduled workflow |
| Hosting | Web → Vercel; jobs → VPS/Actions; data → Supabase |

Python tooling: `ruff` + `black`, full type hints, `pytest`. Package via `pyproject.toml` (uv or pip).

---

## 2. Repo layout

```
/
├── CLAUDE.md                   # top-level Claude Code guide (points here)
├── docs/
│   ├── HANDOVER.md             # this file
│   └── PRD.md
├── .env.example
├── supabase/
│   └── migrations/            # SQL DDL (§4)
├── model/
│   ├── pyproject.toml
│   ├── src/pitchodds/
│   │   ├── db.py              # Supabase/Postgres access
│   │   ├── ingest/
│   │   │   ├── client.py      # throttled football-data.org client (§5)
│   │   │   └── loaders.py     # upsert competitions/teams/matches
│   │   ├── model/
│   │   │   └── dixon_coles.py # fit + predict (§6)
│   │   ├── reasoning/
│   │   │   └── explain.py     # Claude reasoning layer (§8)
│   │   └── eval/
│   │       └── backtest.py    # walk-forward + metrics (§7)
│   └── scripts/
│       ├── run_ingest.py
│       ├── run_predict.py
│       └── run_backtest.py
└── web/                       # Next.js (§9)
    ├── app/
    ├── lib/supabase.ts
    └── components/
```

---

## 3. Environment variables (`.env.example`)

```
FOOTBALL_DATA_API_KEY=
ANTHROPIC_API_KEY=
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=     # server-side jobs only — never ship to the browser
DATABASE_URL=                  # direct Postgres connection for the Python jobs
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=  # browser uses anon key + RLS read-only
```

Never commit real secrets. The web app reads with the **anon** key under read-only RLS;
all writes happen from Python jobs using the **service role** key.

---

## 4. Database schema (Supabase / Postgres)

`competitions`, `teams`, `matches` mirror football-data.org IDs as primary keys (integers)
so ingestion is a clean upsert.

```sql
create table competitions (
  id          integer primary key,        -- football-data.org id
  code        text not null,              -- e.g. 'PL', 'CL'
  name        text not null,
  area        text,
  current_season_start_year integer
);

create table teams (
  id          integer primary key,        -- football-data.org id
  name        text not null,
  short_name  text,
  tla         text,
  crest_url   text
);

create table matches (
  id            integer primary key,      -- football-data.org id
  competition_id integer references competitions(id),
  season_year   integer not null,
  utc_date      timestamptz not null,
  status        text not null,            -- SCHEDULED | TIMED | IN_PLAY | FINISHED | ...
  matchday      integer,
  home_team_id  integer references teams(id),
  away_team_id  integer references teams(id),
  home_goals    integer,                  -- null until FINISHED
  away_goals    integer,                  -- null until FINISHED
  winner        text                      -- HOME_TEAM | DRAW | AWAY_TEAM | null
);
create index on matches (competition_id, utc_date);
create index on matches (status);

create table model_runs (
  id             bigint generated always as identity primary key,
  competition_id integer references competitions(id),
  run_at         timestamptz not null default now(),
  model_version  text not null,           -- e.g. 'dixon_coles_v1'
  params         jsonb not null,          -- {attack:{team_id:..}, defense:{..}, gamma, rho, xi}
  n_matches      integer,
  notes          text
);

create table predictions (
  id             bigint generated always as identity primary key,
  match_id       integer references matches(id),
  model_run_id   bigint references model_runs(id),
  created_at     timestamptz not null default now(),
  lambda_home    double precision,        -- expected home goals
  lambda_away    double precision,        -- expected away goals
  p_home         double precision,
  p_draw         double precision,
  p_away         double precision,
  p_over_25      double precision,
  p_under_25     double precision,
  p_btts_yes     double precision,
  p_btts_no      double precision,
  score_matrix   jsonb,                   -- 2D array P(x,y), x=home goals, y=away goals
  top_scores     jsonb,                   -- [{home, away, prob}, ...] sorted desc
  reasoning      text,                    -- filled by the Claude layer
  unique (match_id, model_run_id)
);
create index on predictions (match_id);
```

RLS: enable on all tables; grant `select` to `anon`; writes only via service role.

---

## 5. football-data.org integration

Base URL `https://api.football-data.org/v4`. Auth header: `X-Auth-Token: <FOOTBALL_DATA_API_KEY>`.

**Free-tier constraints that drive the design:**
- **10 requests/minute.** The client MUST throttle (token bucket or simple ≥6s spacing) and
  handle HTTP 429 with exponential backoff (respect `Retry-After` if present).
- Delayed scores (fine — we only do pre-match). 12 competitions only. Limited history.

Endpoints used:
- `GET /competitions` — list (filter to the free 12 by `code`).
- `GET /competitions/{id}/teams` — teams per competition.
- `GET /competitions/{id}/matches?season={year}` — fixtures + results for a season.
- `GET /competitions/{id}/matches?dateFrom=&dateTo=&status=SCHEDULED` — upcoming.

`ingest/client.py`: one `httpx` client wrapping all calls with the throttle + retry. Log every
request. `ingest/loaders.py`: idempotent **upserts** keyed on football-data IDs — re-running
ingestion must never duplicate rows, and finished results must overwrite the nulls on a
previously-scheduled match.

Backfill: pull as many past seasons of `matches` as the free tier exposes per competition.
Minimum **1 full finished season** per competition before fitting; 2–3 preferred.

---

## 6. The Dixon–Coles model (`model/dixon_coles.py`)

This is the core. Implement exactly as specified. Fit **per competition**.

### 6.1 Model

For a match, home team *i* vs away team *j*, goals are modelled as Poisson with a low-score
dependency correction:

- Home goals `X ~ Poisson(λ)`, `λ = exp(attack_i + defense_j + home_adv)`
- Away goals `Y ~ Poisson(μ)`, `μ = exp(attack_j + defense_i)`

Parameters to estimate per competition:
- `attack_k`, `defense_k` for each team *k*
- `home_adv` (γ in log space, scalar)
- `rho` (ρ) — the Dixon–Coles low-score correction (typically slightly negative)

**Identifiability constraint:** `sum(attack_k) = 0` (enforce by subtracting the mean after each
optimizer step, or via a constrained parameterization). Without this the model is unidentified.

### 6.2 Low-score correction τ

```
τ(x, y; λ, μ, ρ) =
    1 - λ*μ*ρ     if x == 0 and y == 0
    1 + λ*ρ       if x == 0 and y == 1
    1 + μ*ρ       if x == 1 and y == 0
    1 - ρ         if x == 1 and y == 1
    1             otherwise
```

Exact-score probability: `P(X=x, Y=y) = τ(x,y;λ,μ,ρ) · Poisson(x; λ) · Poisson(y; μ)`.

### 6.3 Time-decayed likelihood (fitting)

Weight each historical match by recency so recent form dominates:

```
weight(match) = exp(-ξ · Δt_days)      # Δt_days = (today - match_date) in days
```

Maximise the weighted log-likelihood over all finished matches:

```
LL = Σ_m  weight_m · [ log τ(x_m, y_m; λ_m, μ_m, ρ)
                       + x_m·log λ_m − λ_m
                       + y_m·log μ_m − μ_m ]      # Poisson factorial terms dropped (constant)
```

Fit with `scipy.optimize.minimize` (minimise `−LL`), method `L-BFGS-B`. Reasonable init:
attack/defense = 0, `home_adv = 0.25`, `rho = -0.05`. Guard λ,μ from overflow.

`ξ` (xi) is a **hyperparameter** — tune it in the backtest (§7); a sensible search range is
roughly `0.001–0.005` per day. `ξ = 0` means no decay (all history weighted equally).

### 6.4 Prediction → score matrix → markets

Given fitted params and a fixture (i,j):
1. Compute `λ, μ`.
2. Build a `(K+1) × (K+1)` matrix `M[x][y] = P(X=x, Y=y)` for `x,y in 0..K` (use `K = 10`).
3. **Normalise** so `M` sums to 1 (the τ correction + truncation leave it slightly off).
4. Derive markets by summing cells:
   - `p_home = Σ M[x][y] for x>y`, `p_draw = Σ x==y`, `p_away = Σ x<y`
   - `p_over_25 = Σ M[x][y] for x+y ≥ 3`; `p_under_25 = 1 − p_over_25`
   - `p_btts_yes = Σ M[x][y] for x≥1 and y≥1`; `p_btts_no = 1 − p_btts_yes`
   - `top_scores` = the N highest cells as `(home, away, prob)`.
5. Persist everything to `predictions` (store the full `M` as `score_matrix`).

`scripts/run_predict.py`: for each competition, fit on finished matches, predict all upcoming
SCHEDULED matches, write a `model_runs` row + `predictions` rows.

---

## 7. Evaluation harness (`model/eval/backtest.py`)

**Gate for Phase 2 — must pass before reasoning/frontend.**

- **Walk-forward:** sort matches by date; for each matchday *d*, fit only on matches before *d*,
  predict matchday *d*, record. Roll forward. Never let future leak into training.
- Metrics:
  - **RPS** (Ranked Probability Score) on 1X2 — primary.
  - **Brier** + **log loss** on 1X2, O/U 2.5, BTTS.
  - **Reliability diagram** data (binned predicted prob vs. observed frequency).
- Baselines to beat: naive base rates, "always home." (De-vigged bookmaker odds later if added.)
- Use the harness to tune `ξ` and `K`.

Acceptance: model beats both naive baselines on RPS, across most competitions.

---

## 8. Reasoning layer (`model/reasoning/explain.py`)

Uses the **Anthropic Python SDK** (`anthropic`). Model: **`claude-haiku-4-5`** for cost
(upgrade to `claude-sonnet-4-6` only if quality demands). Verify current model strings at
https://docs.claude.com/en/docs/about-claude/models — do not hardcode a stale string.

For each fixture, build a structured prompt containing ONLY: team names, the model's computed
probabilities (1X2/O/U/BTTS), λ/μ, both teams' last-5 form, and head-to-head. Ask Claude for a
**2–4 sentence** explanation grounded strictly in those numbers.

Hard rules (put them in the system prompt):
- The LLM **explains** the supplied numbers; it must **never invent** stats or alter the
  probabilities. No betting/staking advice.
- `temperature` low (≈0.3). `max_tokens` small (≈300).
- If it has nothing grounded to say, return a one-line neutral summary.

Write the result to `predictions.reasoning`. (v1 passes no live news; the optional news/injury
signal is a post-v1 input to this same layer.)

---

## 9. Frontend (`web/`) — Next.js App Router + TS + Tailwind

Owner leads here; keep it idiomatic and let them drive styling. Requirements:
- **Reads from Supabase only** (anon key, RLS read-only). No football-data.org or model calls.
- Routes: `/` (fixtures by competition), `/match/[id]` (detail: probability bars, scoreline
  heatmap/top-5, form, H2H, reasoning), `/results` (track record), `/calibration` (public metrics).
- Probability bars for 1X2/O/U/BTTS; scoreline section clearly labelled low-confidence.
- Server Components fetch from Supabase; type the DB rows.

When building UI, follow the `frontend-design` skill for visual direction.

---

## 10. Build order (phased) + acceptance criteria

**Phase 0 — Foundation**
- Scaffold repo, `pyproject.toml`, `.env.example`, Supabase migrations.
- Throttled football-data.org client + idempotent loaders.
- Backfill ≥1 finished season per competition.
- ✅ Re-running ingest produces no duplicates; finished results overwrite scheduled nulls;
  no 429s under normal runs.

**Phase 1 — Model**
- Dixon–Coles fit + predict; write `model_runs` + `predictions` with full score matrix and
  all three derived markets + top scorelines.
- ✅ For a known fixture, market probabilities sum correctly (1X2 ≈ 1, O/U pair ≈ 1, BTTS pair ≈ 1)
  and the score matrix normalises to ~1.

**Phase 2 — Evaluation (gate)**
- Walk-forward backtest + RPS/Brier/log-loss/reliability + baselines.
- ✅ Model beats naive baselines on RPS across most competitions.

**Phase 3 — Reasoning**
- Claude layer writes grounded explanations.
- ✅ Reasoning never contradicts the numbers; no invented stats; cost per fixture logged.

**Phase 4 — Frontend**
- Fixtures, match detail, results, calibration pages reading from Supabase.
- ✅ Lighthouse-clean, typed, no client-side calls to the API or model.

---

## 11. Conventions & gotchas

- **Time-series discipline:** never fit on matches at/after the predicted date. Single most
  important correctness rule — a leak makes the backtest a lie.
- **Per-competition models** — do not pool leagues.
- **Idempotent ingestion** — everything keyed on football-data IDs; upsert, never insert-blind.
- **Respect 10 req/min** — throttle + backoff; cache; batch.
- **Batch, not live** — frontend reads Supabase only.
- **Cold start** — competitions with <1 season of data give weak predictions; mark them
  low-confidence rather than hiding the uncertainty.
- **Secrets** — service role key in jobs only; anon + RLS in the browser.
- Python: type hints, `ruff`/`black`, docstrings on the model math (owner reviews this loosely).

---

## 12. Commands

```bash
# Python (from model/)
uv sync                      # or: pip install -e .
python scripts/run_ingest.py
python scripts/run_predict.py
python scripts/run_backtest.py
ruff check . && black --check . && pytest

# Web (from web/)
pnpm install
pnpm dev
pnpm build
```

Scheduling (pick one): VPS cron running `run_ingest.py` then `run_predict.py` a few times
daily; or a GitHub Actions scheduled workflow doing the same.
