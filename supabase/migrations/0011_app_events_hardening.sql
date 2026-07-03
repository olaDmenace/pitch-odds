-- Harden the first-party analytics ingest and make the usage rollup sustainable + observable.
--
-- Audit findings this closes:
--   1. app_events was forgeable/unbounded via direct anon REST inserts: meta jsonb had no size
--      bound and occurred_at accepted any timestamp (rollup-day pollution, storage-bloat DoS).
--   2. The 5-minute rollup did a full DELETE + re-aggregate of the whole table — unbounded cost
--      as events accrue — and nothing pruned raw events.
--   3. A stalled pg_cron job froze the aggregates with no way to notice (silent staleness).

-- 1) Bound the anon-writable surface. The event bag exists for {"compId": 2021}-sized context;
--    the table CHECK also binds writers that bypass /api/track with the public anon key.
alter table app_events
  add constraint app_events_meta_size check (meta is null or pg_column_size(meta) <= 1024);

drop policy "anon insert app_events" on app_events;
create policy "anon insert app_events" on app_events
  for insert to anon
  with check (
    event in ('page_view', 'match_opened', 'follow_toggled', 'filter_changed')
    and (path is null or length(path) <= 200)
    and (session is null or length(session) <= 64)
    and (meta is null or pg_column_size(meta) <= 1024)
    -- Timestamps must be ~now (the column defaults to now(); this stops forged backdating that
    -- would pollute historical rollup days). now() is fine in a policy, unlike a CHECK.
    and occurred_at between now() - interval '1 hour' and now() + interval '5 minutes'
  );

-- 2) Heartbeat: a single-row table stamped by every successful refresh, so a stalled cron is
--    detectable (and surfaceable on /stats) instead of silently freezing the counters.
create table if not exists app_events_rollup_meta (
  id           boolean primary key default true check (id),  -- enforce exactly one row
  refreshed_at timestamptz not null default now()
);
insert into app_events_rollup_meta (id) values (true) on conflict (id) do nothing;
alter table app_events_rollup_meta enable row level security;
create policy "anon read app_events_rollup_meta"
  on app_events_rollup_meta for select to anon using (true);

-- 3) Incremental refresh + retention. Only the last 3 UTC days are recomputed (late arrivals are
--    bounded by the 1-hour timestamp window above), so the 5-minute job does constant work no
--    matter how big history gets. Raw events older than 180 days are pruned — their daily rollup
--    rows are final and persist, so no aggregate history is lost.
create or replace function public.refresh_app_events_rollups()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  since_day date := ((now() at time zone 'utc')::date - 3);
  since_ts  timestamptz := ((now() at time zone 'utc')::date - 3)::timestamp at time zone 'utc';
begin
  delete from public.app_events where occurred_at < now() - interval '180 days';

  delete from public.app_events_daily where day >= since_day;
  insert into public.app_events_daily (day, event, events, sessions)
    select (occurred_at at time zone 'utc')::date, event, count(*), count(distinct session)
    from public.app_events
    where occurred_at >= since_ts
    group by 1, 2;

  delete from public.app_events_visits_daily where day >= since_day;
  insert into public.app_events_visits_daily (day, visits, page_views)
    select (occurred_at at time zone 'utc')::date,
           count(distinct session),
           count(*) filter (where event = 'page_view')
    from public.app_events
    where occurred_at >= since_ts
    group by 1;

  update public.app_events_rollup_meta set refreshed_at = now() where id;
end;
$$;
revoke execute on function public.refresh_app_events_rollups() from public, anon, authenticated;

-- Run once now so the heartbeat starts stamped and the rollups are current.
select public.refresh_app_events_rollups();
