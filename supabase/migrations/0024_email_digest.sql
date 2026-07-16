-- Weekly email digest opt-out. Default on for account holders (they signed up); the account
-- page exposes the toggle and every digest links to it.
alter table public.profiles add column if not exists email_digest boolean not null default true;
