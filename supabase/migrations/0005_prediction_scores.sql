-- Live track record: each pre-match prediction scored against the actual result once the
-- match finishes. Feeds the /results page's live tally (vs the walk-forward backtest).

create table if not exists prediction_scores (
  id             bigint generated always as identity primary key,
  match_id       integer references matches(id),
  model_run_id   bigint references model_runs(id),
  competition_id integer references competitions(id),
  scored_at      timestamptz not null default now(),
  utc_date       timestamptz,
  p_home         double precision,
  p_draw         double precision,
  p_away         double precision,
  p_over_25      double precision,
  p_btts_yes     double precision,
  home_goals     integer,
  away_goals     integer,
  outcome_1x2    text,
  rps            double precision,
  brier_1x2      double precision,
  brier_over25   double precision,
  brier_btts     double precision,
  logloss_1x2    double precision,
  hit_1x2        boolean,
  unique (match_id, model_run_id)
);
create index if not exists prediction_scores_competition_date_idx on prediction_scores (competition_id, utc_date desc);

alter table prediction_scores enable row level security;
create policy "anon read prediction_scores" on prediction_scores for select to anon using (true);
