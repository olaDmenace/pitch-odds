-- First-party, privacy-respecting usage analytics. We own this data (it lives next to the
-- predictions) so we can, if we choose, surface a public usage counter the same way we publish
-- our track record. No accounts, no cookies, no PII: an ephemeral per-tab "session" id (random,
-- not persisted across sessions) is the only identifier, used solely to count distinct visits.
--
-- Writes come from the browser via the /api/track route using the ANON key under an
-- INSERT-ONLY policy — anon can never SELECT raw rows. A CHECK constraint bounds abuse even if
-- someone posts directly with the public anon key. Aggregates are exposed only through the
-- rollup views below, which anon may read.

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
-- Browser (anon) may only INSERT. No select policy => raw rows are never readable client-side.
create policy "anon insert app_events" on app_events for insert to anon with check (true);

-- Aggregate rollups. Views run with the owner's privileges, so they read past the table's RLS;
-- we grant anon SELECT on the aggregates only — never the raw rows.
create or replace view app_events_daily as
  select (occurred_at at time zone 'utc')::date as day,
         event,
         count(*)                 as events,
         count(distinct session)  as sessions
  from app_events
  group by 1, 2;

create or replace view app_events_visits_daily as
  select (occurred_at at time zone 'utc')::date           as day,
         count(distinct session)                          as visits,
         count(*) filter (where event = 'page_view')      as page_views
  from app_events
  group by 1;

grant select on app_events_daily        to anon;
grant select on app_events_visits_daily to anon;
