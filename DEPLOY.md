# Deploying PitchOdds

Three moving parts: the **web app** (Vercel), the **database** (Supabase, already
provisioned), and the **model jobs** (GitHub Actions cron). The web app only ever *reads*
Supabase with the public anon key — every secret lives in the jobs, never in Vercel.

```
football-data.org ─(GitHub Actions cron: ingest)─▶ Supabase ◀─(Vercel: reads only)─ web
                    Dixon-Coles + Claude + sim ────▶
```

---

## 1. Web app — Vercel

1. Import `olaDmenace/pitch-odds` at https://vercel.com/new.
2. **Root Directory = `web/`** — the single critical setting (the Next.js app is in `web/`,
   not the repo root). Framework auto-detects as Next.js; build command `next build`.
3. Environment variables (Settings → Environment Variables, all environments) — **public, safe**:
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://cakudffxumjeqfefhtme.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = (the anon key)
4. Deploy.

Pages are statically prerendered with a **30-minute ISR window** (`export const revalidate`),
reading Supabase at build/revalidation time. Because data is read through the Supabase client
(not Next's instrumented `fetch`), the site won't see *brand-new* model output until the next
ISR window or a redeploy — see the optional deploy hook in step 3 below.

**Never** add `SUPABASE_SERVICE_ROLE_KEY`, `FOOTBALL_DATA_API_KEY`, or `ANTHROPIC_API_KEY` to
Vercel — the web app does not use them.

---

## 2. Database — Supabase

The `pitchodds` project (ref `cakudffxumjeqfefhtme`) already has all migrations applied and
read-only anon RLS. For future schema changes, use the CLI:

```bash
supabase link --project-ref cakudffxumjeqfefhtme
supabase db push        # applies supabase/migrations/*.sql
```

Migrations to date: `0001` schema · `0002` match stage/group · `0003` tournament_sim ·
`0004` calibration · `0005` prediction_scores · `0006` calibration base-Brier ·
`0007` tournament_sim bracket · `0008` competition emblem.

> **⚠️ `0008` (competition emblem) is NOT yet applied** to the live `pitchodds` DB — it was
> authored when MCP/CLI DDL access was unavailable. Apply it before competition emblems will
> populate (the ingest tolerates the missing column until then, and the UI degrades gracefully):
>
> ```sql
> alter table competitions add column if not exists emblem_url text;
> ```
>
> Then run the competitions ingest (`uv run python scripts/run_ingest.py`, or just the daily
> pipeline) so `competitions.emblem_url` fills in.

---

## 3. Model jobs — GitHub Actions (`.github/workflows/pipeline.yml`)

The workflow runs the batch pipeline on a schedule:

- **Daily 06:00 UTC:** `run_ingest` → `run_predict` → `run_reasoning` → `run_tournament`.
- **Monday 05:00 UTC:** also `run_backtest` (feeds `/calibration` + `/results`).
- **Manual:** Actions → *pipeline* → *Run workflow* (optional `run_backtest` toggle).

Add these **repository secrets** (Settings → Secrets and variables → Actions):

| Secret | Used by | Where else |
|---|---|---|
| `FOOTBALL_DATA_API_KEY` | ingest | — |
| `SUPABASE_URL` | all jobs | — |
| `SUPABASE_SERVICE_ROLE_KEY` | all jobs (write) | — never Vercel |
| `ANTHROPIC_API_KEY` | reasoning | — |
| `VERCEL_DEPLOY_HOOK` | *(optional)* refresh the site after a run | Vercel → Settings → Git → Deploy Hooks |

If `VERCEL_DEPLOY_HOOK` is set, the workflow POSTs it at the end so the site refreshes
immediately; otherwise it relies on the 30-minute ISR window.

### Cost / behaviour notes

- A daily run re-fits and writes fresh predictions, so `run_reasoning` re-generates Haiku
  explanations for the day's predictions (~$1/day on `claude-haiku-4-5`). Override the model
  with the `REASONING_MODEL` env var if desired.
- Ingest is throttled to ≤10 req/min and is idempotent (safe to re-run).
- The tournament simulator only runs for in-progress cups (e.g. the World Cup); it skips
  competitions with no upcoming matches.

---

## Local development

```bash
# web
cd web && npm install && npm run dev          # http://localhost:3000  (needs web/.env.local)

# model jobs
cd model && uv sync
uv run python scripts/run_ingest.py           # + run_predict / run_reasoning / run_tournament / run_backtest
uv run pytest                                  # tests
```

`web/.env.local` holds the two `NEXT_PUBLIC_*` values; the repo-root `.env` holds the job
secrets. Both are gitignored.
