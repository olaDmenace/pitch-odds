-- Audience analytics: one enriched row per page view, written server-side by /api/track
-- from Vercel geo headers + user-agent parsing. First-party only, aggregate-minded: no IPs
-- are ever stored, no third-party SDK involved, and referrer/UTM attach only to the first
-- view of a session (so referrer counts read as sessions-by-source, not inflated views).
--
-- RLS is enabled with NO policies on purpose: the service role (track route writes, admin
-- route reads) is the only actor. anon/authenticated cannot read or write this table at all.

create table if not exists public.page_views (
  id            bigint generated always as identity primary key,
  ts            timestamptz not null default now(),
  path          text,
  session       text,
  country       text,   -- ISO-3166 alpha-2 from x-vercel-ip-country
  region        text,
  city          text,
  device        text,   -- mobile | tablet | desktop
  browser       text,
  os            text,
  referrer_host text,   -- external hostname, first view of a session only
  utm_source    text,
  utm_medium    text,
  utm_campaign  text
);

create index if not exists page_views_ts_idx on public.page_views (ts desc);

alter table public.page_views enable row level security;
