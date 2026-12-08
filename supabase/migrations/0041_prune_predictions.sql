-- Retention for `predictions`, the table that filled the database (748 MB of 852 MB on
-- 2026-12-08, against a 500 MB plan). run_predict writes a fresh row for every upcoming match
-- on every run, and nothing ever removed the rows it superseded.
--
-- What is kept, and why nothing visible changes:
--   * the latest row for every match - the only row any reader asks for (the site, the apps,
--     slips, live in-play, Telegram, the digest). Predictions are never written after kickoff,
--     so for a finished match the latest row IS the one that stood at kickoff;
--   * any row a prediction_scores row was scored from - the public record's source, kept even
--     if it is somehow not the latest;
--   * everything from the last `keep` (3 days), so explanation reuse and a late scoring run
--     still find the rows just behind the latest.
-- The public record itself lives in prediction_scores and is not touched.
--
-- Deletes in bounded batches so one call can never hold a long lock; returns the rows removed.

create or replace function public.prune_predictions(
  keep interval default interval '3 days',
  max_rows integer default 20000
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  with doomed as (
    select p.id
    from public.predictions p
    where p.created_at < now() - keep
      and exists (
        select 1 from public.predictions newer
        where newer.match_id = p.match_id and newer.id > p.id
      )
      and not exists (
        select 1 from public.prediction_scores s
        where s.match_id = p.match_id and s.model_run_id = p.model_run_id
      )
    order by p.id
    limit max_rows
  )
  delete from public.predictions p using doomed d where p.id = d.id;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.prune_predictions(interval, integer) from public, anon, authenticated;
grant execute on function public.prune_predictions(interval, integer) to service_role;

-- Nightly, on the reliable clock. A normal day supersedes a few thousand rows; the batch limit
-- only matters for a backlog.
select cron.schedule('prune-predictions', '40 3 * * *', $$select public.prune_predictions()$$);

-- pg_cron's own run log grows by two rows every five minutes (15 MB already). Keep a week.
select cron.schedule(
  'prune-cron-log',
  '50 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);

-- The "is there a newer row for this match" test above, and every reader's "latest row per
-- match", are index-only with this. Without it a 2,000-row prune batch took 32 seconds.
create index if not exists predictions_match_id_id_idx on public.predictions (match_id, id desc);
