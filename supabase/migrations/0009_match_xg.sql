-- xG per match from FBref/StatsBomb, keyed on our match_id (idempotent upsert).
-- Separate table keeps the football-data.org mirror clean; anon may read.
create table if not exists match_xg (
  match_id   integer primary key references matches(id),
  xg_home    double precision not null,
  xg_away    double precision not null,
  source     text not null default 'fbref',
  fetched_at timestamptz not null default now()
);

alter table match_xg enable row level security;
create policy "anon read match_xg" on match_xg for select to anon using (true);
