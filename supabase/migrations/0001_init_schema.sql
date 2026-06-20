-- PitchOdds initial schema (HANDOVER.md §4)
-- competitions / teams / matches mirror football-data.org integer IDs as primary keys
-- so ingestion is a clean, idempotent upsert. RLS: anon may only SELECT; all writes
-- come from Python jobs using the service-role key (which bypasses RLS).

create table if not exists competitions (
  id          integer primary key,        -- football-data.org id
  code        text not null,              -- e.g. 'PL', 'CL'
  name        text not null,
  area        text,
  current_season_start_year integer
);

create table if not exists teams (
  id          integer primary key,        -- football-data.org id
  name        text not null,
  short_name  text,
  tla         text,
  crest_url   text
);

create table if not exists matches (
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
create index if not exists matches_competition_date_idx on matches (competition_id, utc_date);
create index if not exists matches_status_idx on matches (status);

create table if not exists model_runs (
  id             bigint generated always as identity primary key,
  competition_id integer references competitions(id),
  run_at         timestamptz not null default now(),
  model_version  text not null,           -- e.g. 'dixon_coles_v1'
  params         jsonb not null,          -- {attack:{team_id:..}, defense:{..}, gamma, rho, xi}
  n_matches      integer,
  notes          text
);

create table if not exists predictions (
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
  reasoning      text,                    -- filled by the Claude reasoning layer
  unique (match_id, model_run_id)
);
create index if not exists predictions_match_idx on predictions (match_id);

-- Row Level Security: public web app uses the anon key and may only read.
alter table competitions enable row level security;
alter table teams        enable row level security;
alter table matches      enable row level security;
alter table model_runs   enable row level security;
alter table predictions  enable row level security;

create policy "anon read competitions" on competitions for select to anon using (true);
create policy "anon read teams"        on teams        for select to anon using (true);
create policy "anon read matches"      on matches      for select to anon using (true);
create policy "anon read model_runs"   on model_runs   for select to anon using (true);
create policy "anon read predictions"  on predictions  for select to anon using (true);
