-- Free Pro passes: every account gets 3 one-day passes to sample the full Pro desk
-- (pending slips, The Banker, live probs, full scoreline board) before paying. Answers the
-- tester "why pay?" objection with a taste instead of a pitch. Adopted 2026-07-30.
--
-- Tamper-safety: profiles has no UPDATE policy for authenticated users (all writes go
-- through service-role routes), so the SECURITY DEFINER function below is the only way a
-- user can touch these columns.

alter table public.profiles
  add column if not exists pro_passes int not null default 3 check (pro_passes >= 0),
  add column if not exists pro_pass_until timestamptz;

-- Pro = active/trialing sub, OR an unexpired free pass, OR admin.
create or replace function public.is_pro()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions
    where profile_id = auth.uid()
      and status in ('trialing','active')
      and (current_period_end is null or current_period_end > now())
  ) or exists (
    select 1 from public.profiles
    where id = auth.uid() and pro_pass_until > now()
  ) or public.is_admin();
$$;

-- Burn one pass -> 24h of Pro. Refuses while a pass is already running (no stacking) and
-- when none are left; always reports the current state so the UI needs no second query.
create or replace function public.redeem_pro_pass()
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  p public.profiles%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;
  update public.profiles
     set pro_passes = pro_passes - 1,
         pro_pass_until = now() + interval '24 hours'
   where id = auth.uid()
     and pro_passes > 0
     and (pro_pass_until is null or pro_pass_until <= now())
   returning * into p;
  if not found then
    select * into p from public.profiles where id = auth.uid();
    return jsonb_build_object(
      'ok', false,
      'reason', case when p.pro_pass_until > now() then 'pass_active' else 'none_left' end,
      'passes', coalesce(p.pro_passes, 0),
      'active_until', p.pro_pass_until
    );
  end if;
  return jsonb_build_object(
    'ok', true,
    'passes', p.pro_passes,
    'active_until', p.pro_pass_until
  );
end;
$$;

revoke all on function public.redeem_pro_pass() from public, anon;
grant execute on function public.redeem_pro_pass() to authenticated;
