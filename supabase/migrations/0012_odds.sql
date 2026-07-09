-- Bookmaker odds, append-only snapshots. Two producers write here:
--   1. Historical ingest (football-data.co.uk CSVs): one pre-match snapshot per match/bookmaker/
--      market, captured_at = kickoff (the CSVs collect odds 1-2 days before kickoff — the same
--      cadence our own predictions publish at). Idempotent upsert on the full unique key.
--   2. Live capture (odds-api.io): repeated pre-kickoff snapshots, each with its own captured_at.
-- Consumers: the pre-registered market-blend experiment, the public market benchmark on
-- /calibration, and (later) the product odds display. All reads must respect time-series
-- discipline: only snapshots captured BEFORE the prediction date may inform anything.

create table if not exists odds (
  id          bigint generated always as identity primary key,
  match_id    integer not null references matches(id),
  bookmaker   text not null,           -- 'B365', 'PS' (Pinnacle), 'sportybet', 'bet9ja', '1xbet'
  market      text not null,           -- '1x2' | 'ou25'
  source      text not null,           -- 'football-data.co.uk' | 'odds-api.io'
  captured_at timestamptz not null,
  -- decimal odds; the columns used depend on market
  home  double precision,              -- 1x2
  draw  double precision,
  away  double precision,
  over  double precision,              -- ou25 (2.5 goals line)
  under double precision,
  constraint odds_market_chk check (market in ('1x2', 'ou25')),
  unique (match_id, bookmaker, market, source, captured_at)
);
create index if not exists odds_match_idx on odds (match_id, market, captured_at desc);

alter table odds enable row level security;
-- Odds are public data we may render on the site; writes come only from service-role jobs.
create policy "anon read odds" on odds for select to anon using (true);

-- The market's own performance on the same holdout the model is scored on — the honest
-- benchmark: "here's the market's RPS, here's ours". Null until the benchmark job fills it.
alter table calibration add column if not exists market_rps double precision;
alter table calibration add column if not exists market_n  integer;
