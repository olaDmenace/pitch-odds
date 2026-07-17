-- Top scorers per competition/season, from football-data.org /competitions/{id}/scorers.
-- Refreshed by the daily pipeline (scripts/run_ingest_scorers.py); read-only for the web.
-- Keyed on (competition, season, player name) — the endpoint has no stable player id on
-- the free tier that survives transfers cleanly, and a name collision within one season's
-- top-10 of one competition is practically impossible.

create table if not exists public.top_scorers (
  competition_id integer not null references public.competitions (id),
  season_year integer not null,
  player_name text not null,
  team_id integer references public.teams (id),
  goals integer not null default 0,
  assists integer,
  penalties integer,
  matches_played integer,
  updated_at timestamptz not null default now(),
  primary key (competition_id, season_year, player_name)
);

alter table public.top_scorers enable row level security;

-- Public read for everyone (anon AND authenticated — the 0023 lesson).
create policy "top_scorers public read" on public.top_scorers
  for select to anon, authenticated using (true);
