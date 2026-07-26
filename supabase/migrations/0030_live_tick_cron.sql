-- Supabase becomes the clock (2026-07-26): GitHub's best-effort cron skipped, drifted, and
-- finally ran out of free minutes — pg_cron fires on time, every time, for free. Every 5
-- minutes it POSTs to the live-tick Edge Function, which maintains the live view, closes
-- finished matches, and (optionally) dispatches the heavy GitHub steps only when something
-- actually finished.
--
-- Prerequisites (dashboard, one-time):
--   1. Vault secret named  tick_secret  (Project Settings → Vault) — any long random string.
--   2. The same value as the Edge Function secret  TICK_SECRET  on live-tick.
--   3. Edge Function secret  FOOTBALL_DATA_API_KEY  on live-tick.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Re-runnable: drop any previous schedule of the same name first.
do $$
begin
  perform cron.unschedule('live-tick');
exception
  when others then null;
end $$;

select cron.schedule(
  'live-tick',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://cakudffxumjeqfefhtme.supabase.co/functions/v1/live-tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-tick-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'tick_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
