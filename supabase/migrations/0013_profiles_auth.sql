-- Stage 1 of the product build: identities, roles, referral scaffolding.
-- One row per auth user, auto-created by trigger. The owner's email is seeded as admin so no
-- manual promotion step is needed. Referral columns land now so history is complete from the
-- first signup; reward mechanics come with billing (stage 2).

create table if not exists profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text,
  role          text not null default 'member' check (role in ('member', 'admin')),
  referral_code text unique not null,
  referred_by   uuid references profiles(id),
  created_at    timestamptz not null default now()
);

alter table profiles enable row level security;

-- Admin check as SECURITY DEFINER so the admin-reads-all policy doesn't recurse into RLS.
create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;
revoke execute on function public.is_admin() from anon;

create policy "own profile read"  on profiles for select to authenticated using (auth.uid() = id);
create policy "admin reads all"   on profiles for select to authenticated using (public.is_admin());

-- Auto-provision a profile on signup; owner email becomes admin.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, role, referral_code)
  values (
    new.id,
    new.email,
    case when new.email = 'oladmenace@gmail.com' then 'admin' else 'member' end,
    substr(md5(new.id::text || clock_timestamp()::text), 1, 8)
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Strip Supabase's default EXECUTE grants. handle_new_user is trigger-only (runs as owner);
-- is_admin must remain executable by authenticated because RLS policies evaluate it as the
-- caller — the one remaining advisor WARN is by design (it only reports the caller's own role).
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
