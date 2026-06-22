-- Competition emblem (logo) URL from football-data's `emblem` field, for headers in the UI.
alter table competitions add column if not exists emblem_url text;
