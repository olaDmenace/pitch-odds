-- The slips_read_tiered policy (0026) references is_pro() in a disjunct the planner may
-- evaluate for anon rows — and anon was never granted EXECUTE on it, turning the public
-- slips read into "permission denied for function is_pro" for signed-out visitors.
-- is_pro() is SECURITY DEFINER and returns false when auth.uid() is null, so granting
-- execute to anon exposes nothing.

grant execute on function public.is_pro() to anon, authenticated;
