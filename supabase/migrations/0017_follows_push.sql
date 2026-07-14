-- Applied live via MCP 2026-07-14. Phase 5: server-side team follows + push tokens.
-- team_follows: authed users, own rows. push_tokens: devices may register pre-sign-in (digest
-- pings need no account); anon INSERT bounded by a strict Expo-token shape CHECK; tokens are
-- readable only by the pipeline (service role) — no anon/authenticated SELECT.

create table if not exists team_follows (
  profile_id uuid not null references profiles(id) on delete cascade,
  team_id    integer not null references teams(id),
  created_at timestamptz not null default now(),
  primary key (profile_id, team_id)
);
alter table team_follows enable row level security;
create policy "own follows all" on team_follows for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

create table if not exists push_tokens (
  token      text primary key,
  profile_id uuid references profiles(id) on delete set null,
  platform   text check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  constraint push_token_shape check (token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_\-]{10,60}\]$')
);
alter table push_tokens enable row level security;
create policy "anon register token" on push_tokens for insert to anon, authenticated
  with check (true);
create policy "own token update" on push_tokens for update to authenticated
  using (profile_id is null or profile_id = auth.uid());
