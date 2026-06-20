-- Walk-forward backtest metrics per competition (feeds the Results + Calibration pages).
-- reliability: [{ bin_lo, bin_hi, mean_predicted, observed, count }, ...] for the home-win event.

create table if not exists calibration (
  id                  bigint generated always as identity primary key,
  competition_id      integer references competitions(id),
  run_at              timestamptz not null default now(),
  n_test              integer,
  model_rps           double precision,
  base_rps            double precision,
  home_rps            double precision,
  model_brier_1x2     double precision,
  model_brier_over25  double precision,
  model_brier_btts    double precision,
  model_logloss_1x2   double precision,
  reliability         jsonb,
  notes               text
);
create index if not exists calibration_competition_run_idx on calibration (competition_id, run_at desc);

alter table calibration enable row level security;
create policy "anon read calibration" on calibration for select to anon using (true);
