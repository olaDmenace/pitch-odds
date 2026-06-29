-- First-party, privacy-respecting usage analytics. We own this data (it lives next to the
-- predictions) so we can, if we choose, surface a public usage counter the same way we publish
-- our track record. No accounts, no cookies, no PII: an ephemeral per-tab "session" id (random,
-- not persisted across sessions) is the only identifier, used solely to count distinct visits.
--
-- Writes come from the browser via the /api/track route using the ANON key under an
-- INSERT-ONLY policy — anon can never SELECT raw rows. A CHECK constraint bounds abuse even if
-- someone posts directly with the public anon key. Aggregates are exposed only through the
-- rollup tables below, which anon may read.

create table if not exists app_events (
  id          bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  event       text not null,             -- 'page_view' | 'match_opened' | 'follow_toggled' | 'filter_changed'
  path        text,                      -- pathname only (no query string, no PII)
  session     text,                      -- ephemeral per-tab id, for distinct-visit counts only
  meta        jsonb,                     -- tiny event bag, e.g. {"compId": 2021}
  constraint app_events_event_chk
    check (event in ('page_view', 'match_opened', 'follow_toggled', 'filter_changed')),
  constraint app_events_path_len    check (path is null or length(path) <= 200),
  constraint app_events_session_len check (session is null or length(session) <= 64)
);
create index if not exists app_events_occurred_idx on app_events (occurred_at desc);
create index if not exists app_events_event_idx    on app_events (event, occurred_at desc);

alter table app_events enable row level security;
-- Browser (anon) may only INSERT, and the WITH CHECK re-validates every row at the RLS layer
-- (defence-in-depth mirroring the table CHECKs). No SELECT policy => raw rows are never readable
-- client-side; that is also why /api/track inserts with return=minimal (an INSERT ... RETURNING
-- would additionally require a SELECT policy and be rejected).
create policy "anon insert app_events" on app_events
  for insert to anon
  with check (
    event in ('page_view', 'match_opened', 'follow_toggled', 'filter_changed')
    and (path is null or length(path) <= 200)
    and (session is null or length(session) <= 64)
  );

-- Aggregate rollups as plain TABLES (not SECURITY DEFINER views/functions — those trip the
-- Supabase security linter when anon can read/call them). Raw rows stay private; anon reads only
-- these aggregates, which hold no raw rows and no PII. A scheduled refresh keeps them current.
create table if not exists app_events_daily (
  day      date   not null,
  event    text   not null,
  events   bigint not null default 0,
  sessions bigint not null default 0,
  primary key (day, event)
);
create table if not exists app_events_visits_daily (
  day        date   not null primary key,
  visits     bigint not null default 0,
  page_views bigint not null default 0
);

alter table app_events_daily        enable row level security;
alter table app_events_visits_daily enable row level security;
-- Aggregates are safe to expose; a USING (true) SELECT policy is the standard public-read pattern.
create policy "anon read app_events_daily"        on app_events_daily        for select to anon using (true);
create policy "anon read app_events_visits_daily" on app_events_visits_daily for select to anon using (true);

-- Recompute both rollups from the private raw events. SECURITY DEFINER so it can read past the
-- raw table's RLS; EXECUTE is revoked from anon/authenticated so it is not an anon-callable
-- definer function — only the scheduler (which runs with elevated rights) invokes it.
create or replace function public.refresh_app_events_rollups()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.app_events_daily;
  insert into public.app_events_daily (day, event, events, sessions)
    select (occurred_at at time zone 'utc')::date, event, count(*), count(distinct session)
    from public.app_events
    group by 1, 2;

  delete from public.app_events_visits_daily;
  insert into public.app_events_visits_daily (day, visits, page_views)
    select (occurred_at at time zone 'utc')::date,
           count(distinct session),
           count(*) filter (where event = 'page_view')
    from public.app_events
    group by 1;
end;
$$;
revoke execute on function public.refresh_app_events_rollups() from public, anon, authenticated;

-- Refresh every 5 minutes via pg_cron, and once now to seed.
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'refresh-app-events-rollups';
select cron.schedule('refresh-app-events-rollups', '*/5 * * * *',
                     $$select public.refresh_app_events_rollups();$$);
select public.refresh_app_events_rollups();
