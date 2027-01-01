-- In-app usage, so we can see which screens and features the native app's readers use and
-- where they meet the Pro gate. First-party and anonymous, like the web beacon (0010, 0033):
-- no account id, no email, no IP, no device or advertising identifier. `session` is a random
-- id held in memory for one run of the app and gone when the app closes.
--
-- Unlike app_events this table has no public rollup: the Pro funnel is not public data.
-- RLS is on with NO policies, so the service role (the /api/track/app route writes, the
-- admin audience route reads) is the only actor.

create table if not exists public.app_usage (
  id       bigint generated always as identity primary key,
  ts       timestamptz not null default now(),
  session  text,
  platform text,    -- ios | android
  version  text,    -- app version, e.g. 1.1.0
  country  text,    -- ISO-3166 alpha-2 from the edge header; the IP itself is never stored
  event    text not null,
  screen   text,    -- the screen the reader was on, e.g. /slips
  pro      boolean, -- membership as the app last knew it; null when not yet known
  meta     jsonb,
  constraint app_usage_event_len   check (length(event) <= 40),
  constraint app_usage_screen_len  check (screen is null or length(screen) <= 60),
  constraint app_usage_session_len check (session is null or length(session) <= 64),
  constraint app_usage_meta_size   check (meta is null or pg_column_size(meta) <= 512)
);

create index if not exists app_usage_ts_idx on public.app_usage (ts desc);

alter table public.app_usage enable row level security;

-- Raw rows are kept for 180 days, the same window as app_events.
select cron.unschedule(jobid) from cron.job where jobname = 'prune-app-usage';
select cron.schedule(
  'prune-app-usage',
  '17 3 * * *',
  $$delete from public.app_usage where ts < now() - interval '180 days';$$
);
