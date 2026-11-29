-- Small key/value store for operational state. First user: the outage watchdog
-- (web/app/api/cron/watchdog), which records the last alert it sent so an unchanged problem
-- is re-sent every 12 hours, not every hour.
--
-- Service-role only: row-level security is on and there are no policies, so the anon and
-- authenticated roles can neither read nor write it.
create table if not exists public.ops_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.ops_state enable row level security;
