-- Both-Teams-To-Score prices.
--
-- The app has published BTTS probabilities since launch, but the slip builder could never
-- use them: odds-api.io returns a "Both Teams To Score" market and capture_odds.py simply
-- dropped it, so `odds` only ever held '1x2' and 'ou25'. On 2026-09-03 the builder passed
-- over a 54.9% BTTS leg for a 52.4% over/under leg purely because the BTTS one had no price.
-- Two markets to choose from instead of three, for no reason but a missing parser branch.
--
-- Reuses the existing yes/no shape rather than overloading over/under, so a row's market
-- column and its populated columns always agree.

alter table public.odds add column if not exists yes double precision;  -- btts
alter table public.odds add column if not exists no  double precision;

alter table public.odds drop constraint if exists odds_market_chk;
alter table public.odds
  add constraint odds_market_chk check (market in ('1x2', 'ou25', 'btts'));
