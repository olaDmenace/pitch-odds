-- The public-read policies were granted to anon ONLY, so any SIGNED-IN client (the mobile app,
-- which always queries with its session) got zero rows from every public table: empty Results,
-- broken match detail queries, dead Pro odds. Extend all public reads (and the analytics
-- insert) to authenticated as well.
alter policy "anon read matches" on public.matches to anon, authenticated;
alter policy "anon read teams" on public.teams to anon, authenticated;
alter policy "anon read competitions" on public.competitions to anon, authenticated;
alter policy "anon read predictions" on public.predictions to anon, authenticated;
alter policy "anon read prediction_scores" on public.prediction_scores to anon, authenticated;
alter policy "anon read calibration" on public.calibration to anon, authenticated;
alter policy "anon read match_xg" on public.match_xg to anon, authenticated;
alter policy "anon read model_runs" on public.model_runs to anon, authenticated;
alter policy "anon read odds" on public.odds to anon, authenticated;
alter policy "anon read tournament_sim" on public.tournament_sim to anon, authenticated;
alter policy "anon read app_events_daily" on public.app_events_daily to anon, authenticated;
alter policy "anon read app_events_rollup_meta" on public.app_events_rollup_meta to anon, authenticated;
alter policy "anon read app_events_visits_daily" on public.app_events_visits_daily to anon, authenticated;
alter policy "anon insert app_events" on public.app_events to anon, authenticated;
