-- Tournament structure on matches, for the bracket/group simulator (HANDOVER §6 follow-on).
-- Null for league competitions; populated for cups (World Cup, Champions League, Euros, …).
-- 'group' is a SQL reserved word, hence group_name.

alter table matches add column if not exists stage      text;
alter table matches add column if not exists group_name text;

create index if not exists matches_competition_stage_idx on matches (competition_id, stage);
