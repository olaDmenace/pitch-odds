-- In-app account deletion (App Review 5.1.1(v), rejection 2026-08-24): an app that lets
-- users create an account MUST let them delete it from inside the app. "Email us" is not
-- acceptable. SECURITY DEFINER so a signed-in user can remove their own auth row.
--
-- Order matters: the referral graph and push tokens are cleared first, then the auth row —
-- profiles (and everything cascading from it: subscriptions, follows, redemptions) go with it.

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  -- profiles.referred_by has no ON DELETE rule: null the links or the delete fails.
  update public.profiles set referred_by = null where referred_by = uid;
  -- Devices must stop receiving pushes for an account that no longer exists.
  delete from public.push_tokens where profile_id = uid;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
