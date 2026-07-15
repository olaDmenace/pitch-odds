-- Daily Slips + live match state.
--
-- daily_slips: accumulator slips built to a target combined bookmaker odds (5/10/20), with the
-- model's honest probability of the WHOLE slip landing. The honesty contract applies: every slip
-- is settled publicly, wins and losses alike. Today's pending slips are the Pro perk; the settled
-- record is public.
--
-- live_state: current score/status for in-play matches (free, drives the LIVE badge).
-- live_probs: the model's re-adjusted in-play probabilities (Pro-only via RLS).
-- Both are written by the live tick job with the service role (bypasses RLS).

create table if not exists public.daily_slips (
  id bigint generated always as identity primary key,
  slip_date date not null,
  target_odds integer not null check (target_odds in (5, 10, 20)),
  legs jsonb not null,
  combined_odds double precision not null,
  model_prob double precision not null,
  status text not null default 'pending' check (status in ('pending', 'won', 'lost', 'void')),
  legs_won integer,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (slip_date, target_odds)
);

alter table public.daily_slips enable row level security;

create policy "slips_public_when_settled" on public.daily_slips
  for select using (status <> 'pending' or public.is_pro());

create table if not exists public.live_state (
  match_id integer primary key references public.matches (id) on delete cascade,
  status text not null,
  minute_est integer,
  home_goals integer not null default 0,
  away_goals integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.live_state enable row level security;

create policy "live_state_public_read" on public.live_state for select using (true);

create table if not exists public.live_probs (
  match_id integer primary key references public.matches (id) on delete cascade,
  p_home double precision not null,
  p_draw double precision not null,
  p_away double precision not null,
  updated_at timestamptz not null default now()
);

alter table public.live_probs enable row level security;

create policy "live_probs_pro_read" on public.live_probs for select using (public.is_pro());
