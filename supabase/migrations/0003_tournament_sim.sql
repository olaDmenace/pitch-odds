-- Monte Carlo tournament simulation results (one row per competition per run).
-- probabilities: { "<team_id>": { "p_advance": .., "p_final": .., "p_winner": .. }, ... }

create table if not exists tournament_sim (
  id             bigint generated always as identity primary key,
  competition_id integer references competitions(id),
  run_at         timestamptz not null default now(),
  n_sims         integer,
  probabilities  jsonb not null,
  notes          text
);
create index if not exists tournament_sim_competition_run_idx on tournament_sim (competition_id, run_at desc);

alter table tournament_sim enable row level security;
create policy "anon read tournament_sim" on tournament_sim for select to anon using (true);
