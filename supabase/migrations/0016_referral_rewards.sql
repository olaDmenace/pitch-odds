-- Applied live via MCP 2026-07-14. Referral rewards: first genuine paid activation of a
-- referred member grants their referrer 30 days of Pro. One reward per referee (unique =
-- idempotent); single SQL implementation shared by web activation + daily reconciliation.
-- (Full definition mirrors the applied migration; see git history of the MCP apply.)

create table if not exists referral_rewards (
  id          bigint generated always as identity primary key,
  referrer_id uuid not null references profiles(id) on delete cascade,
  referee_id  uuid not null unique references profiles(id) on delete cascade,
  days        integer not null,
  created_at  timestamptz not null default now()
);
alter table referral_rewards enable row level security;
create policy "own rewards read" on referral_rewards for select to authenticated
  using (referrer_id = auth.uid() or public.is_admin());

create or replace function public.grant_referral_reward(referee uuid)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  ref_by uuid;
  reward_days constant integer := 30;
  base timestamptz;
begin
  select referred_by into ref_by from public.profiles where id = referee;
  if ref_by is null then return false; end if;
  begin
    insert into public.referral_rewards (referrer_id, referee_id, days)
    values (ref_by, referee, reward_days);
  exception when unique_violation then
    return false;
  end;
  select greatest(now(), coalesce(max(current_period_end), now()))
    into base
    from public.subscriptions where profile_id = ref_by and plan_id = 'pro';
  insert into public.subscriptions (profile_id, plan_id, status, current_period_end, updated_at)
  values (ref_by, 'pro', 'trialing', base + make_interval(days => reward_days), now())
  on conflict (profile_id, plan_id) do update
    set current_period_end = excluded.current_period_end,
        status = case when subscriptions.status = 'active' then 'active' else 'trialing' end,
        updated_at = now();
  return true;
end;
$$;
revoke execute on function public.grant_referral_reward(uuid) from public, anon, authenticated;
