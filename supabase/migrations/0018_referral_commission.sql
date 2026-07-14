-- Applied live via MCP 2026-07-14. Referral rewards become CASH COMMISSION: 10% of the plan
-- price on a referred member's first conversion, recorded as a payable ledger entry (paid
-- manually from /admin). Replaces the 30-free-days credit; one reward per referee unchanged.
alter table referral_rewards add column if not exists amount_ngn integer not null default 0;
alter table referral_rewards add column if not exists paid boolean not null default false;

create or replace function public.grant_referral_reward(referee uuid)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  ref_by uuid;
  commission_pct constant numeric := 0.10;  -- owner-tunable: 5-10% band agreed 2026-07-14
  price integer;
begin
  select referred_by into ref_by from public.profiles where id = referee;
  if ref_by is null then return false; end if;
  select price_ngn into price from public.plans where id = 'pro';
  begin
    insert into public.referral_rewards (referrer_id, referee_id, days, amount_ngn)
    values (ref_by, referee, 0, round(coalesce(price, 0) * commission_pct));
  exception when unique_violation then
    return false;
  end;
  return true;
end;
$$;
revoke execute on function public.grant_referral_reward(uuid) from public, anon, authenticated;
