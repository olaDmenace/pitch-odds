# Supabase

Database for PitchOdds. Migrations live in `migrations/` and are the source of truth for
the schema (HANDOVER.md §4).

## Project

- **Name:** `pitchodds`
- **Ref:** `cakudffxumjeqfefhtme`
- **URL:** https://cakudffxumjeqfefhtme.supabase.co
- **Region:** us-west-1

(Project ref and URL are not secrets. The service-role key is — it lives only in `.env`,
which is gitignored.)

## Applying migrations

Migrations are applied to the linked project with the Supabase CLI:

```bash
supabase link --project-ref cakudffxumjeqfefhtme
supabase db push
```

`0001_init_schema.sql` (competitions, teams, matches, model_runs, predictions + read-only
anon RLS) has already been applied to the project above.

## Access model

- Python jobs write using the **service-role** key (bypasses RLS).
- The browser reads using the **anon** key under read-only RLS — every table has a
  `select`-to-`anon` policy and no insert/update/delete policy.
