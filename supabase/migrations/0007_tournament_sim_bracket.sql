-- Projected knockout bracket for tournaments simulated with a real bracket template.
-- bracket: { "draw_mode": "template", "competition_code": "WC",
--            "ties": [ { "a": {"label":"2A","team_id":..}, "b": {"label":"2B","team_id":..} }, ... ] }
-- Null for tournaments drawn at random (no template) — the UI then shows the odds table only.

alter table tournament_sim add column if not exists bracket jsonb;
