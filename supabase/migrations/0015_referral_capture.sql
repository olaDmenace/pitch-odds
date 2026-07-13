-- Applied live via MCP 2026-07-14. Referral capture: signups carry the referrer's code in auth
-- metadata (set by the login page from the ?ref= cookie); the profile trigger resolves it to
-- referred_by. Self-referral is impossible by construction (referrer exists before insert).
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  ref_code text := new.raw_user_meta_data ->> 'referred_by_code';
  referrer uuid;
begin
  if ref_code is not null then
    select id into referrer from public.profiles where referral_code = ref_code limit 1;
  end if;
  insert into public.profiles (id, email, role, referral_code, referred_by)
  values (
    new.id,
    new.email,
    case when new.email = 'oladmenace@gmail.com' then 'admin' else 'member' end,
    substr(md5(new.id::text || clock_timestamp()::text), 1, 8),
    referrer
  );
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
