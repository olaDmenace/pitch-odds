-- Applied live via MCP 2026-07-13 (billing_plans_promos). Kept in-repo for parity.
-- Stage 2: plans, subscriptions, promo codes, referral redemptions.
-- Prices live in the DB so the owner edits them from /admin without code changes.

create table if not exists plans (
  id         text primary key,
  name       text not null,
  price_ngn  integer not null check (price_ngn >= 0),
  perks      jsonb not null default '[]',
  flw_plan_id text,
  active     boolean not null default true
);
insert into plans (id, name, price_ngn, perks) values
  ('pro', 'PitchOdds Pro', 20000,
   '["Model vs Market view","API keys + higher limits","Kickoff & followed-team alerts","Premium Telegram group"]')
on conflict (id) do nothing;

create table if not exists subscriptions (
  id           bigint generated always as identity primary key,
  profile_id   uuid not null references profiles(id) on delete cascade,
  plan_id      text not null references plans(id),
  status       text not null default 'inactive'
               check (status in ('inactive','trialing','active','past_due','cancelled')),
  current_period_end timestamptz,
  flw_tx_ref   text,
  flw_customer text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (profile_id, plan_id)
);

create table if not exists promo_codes (
  code            text primary key,
  free_days       integer not null default 0 check (free_days between 0 and 365),
  percent_off     integer not null default 0 check (percent_off between 0 and 100),
  max_redemptions integer,
  redeemed        integer not null default 0,
  expires_at      timestamptz,
  active          boolean not null default true
);

create table if not exists promo_redemptions (
  id         bigint generated always as identity primary key,
  code       text not null references promo_codes(code),
  profile_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (code, profile_id)
);

create or replace function public.is_pro()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions
    where profile_id = auth.uid()
      and status in ('trialing','active')
      and (current_period_end is null or current_period_end > now())
  ) or public.is_admin();
$$;
revoke execute on function public.is_pro() from public, anon;

alter table plans             enable row level security;
alter table subscriptions     enable row level security;
alter table promo_codes       enable row level security;
alter table promo_redemptions enable row level security;

create policy "anyone reads active plans" on plans for select to anon, authenticated using (active);
create policy "own subscription read"  on subscriptions for select to authenticated using (profile_id = auth.uid());
create policy "admin subs read"        on subscriptions for select to authenticated using (public.is_admin());
create policy "own redemptions read"   on promo_redemptions for select to authenticated using (profile_id = auth.uid());
create policy "admin promo read"       on promo_codes for select to authenticated using (public.is_admin());
