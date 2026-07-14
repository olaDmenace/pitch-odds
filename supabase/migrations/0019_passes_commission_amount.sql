-- Applied live via MCP 2026-07-15. Season Pass (150k, 305d) + Weekend Pass (5k, 3d) as
-- one-time purchases via plans.duration_days; grant_referral_reward(referee, paid_amount)
-- now takes 10% of the amount actually paid on first conversion.
alter table plans add column if not exists duration_days integer not null default 32;
insert into plans (id, name, price_ngn, perks, active) values
  ('season', 'Season Pass', 150000,
   '["Everything in Pro for the whole season","10 months for the price of 7.5","One payment - no renewals"]', true),
  ('weekend', 'Weekend Pass', 5000,
   '["Everything in Pro for 3 days","Perfect for a big match weekend"]', true)
on conflict (id) do nothing;
update plans set duration_days = 305 where id = 'season';
update plans set duration_days = 3   where id = 'weekend';
update plans set duration_days = 32  where id = 'pro';
drop function if exists public.grant_referral_reward(uuid);
create or replace function public.grant_referral_reward(referee uuid, paid_amount integer)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  ref_by uuid;
  commission_pct constant numeric := 0.10;
begin
  select referred_by into ref_by from public.profiles where id = referee;
  if ref_by is null then return false; end if;
  begin
    insert into public.referral_rewards (referrer_id, referee_id, days, amount_ngn)
    values (ref_by, referee, 0, round(coalesce(paid_amount, 0) * commission_pct));
  exception when unique_violation then
    return false;
  end;
  return true;
end;
$$;
revoke execute on function public.grant_referral_reward(uuid, integer) from public, anon, authenticated;
