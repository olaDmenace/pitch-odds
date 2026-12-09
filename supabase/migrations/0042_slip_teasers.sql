-- Locked slip cards for non-members (owner decision 2026-12-09, docs/ROADMAP.md §1.3i).
--
-- Pending slips stay behind Pro (0029, 0039): row-level security returns none of them to a
-- visitor without Pro, except the Call of the Day. That left the visitor with a blank wall,
-- "today's slips are for members", and nothing to show what is behind it.
--
-- This function returns the SHAPE of each pending slip and never its picks: which tier, how
-- many legs, the combined odds, the model's chance of it landing, and when it was published.
-- Every value is the real one. The legs column is not selected, so no match, market or pick
-- can be read through it. Once a slip settles it is public in full, as before.
--
-- security definer: it has to read rows the caller's own policy hides.

create or replace function public.slip_teasers()
returns table (
  id bigint,
  slip_date date,
  target_odds integer,
  variant integer,
  combined_odds double precision,
  model_prob double precision,
  legs_count integer,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id::bigint,
         s.slip_date::date,
         s.target_odds::integer,
         coalesce(s.variant, 1)::integer,
         s.combined_odds::double precision,
         s.model_prob::double precision,
         jsonb_array_length(s.legs::jsonb)::integer,
         s.created_at
  from public.daily_slips s
  where s.status = 'pending'
  order by s.slip_date desc, s.target_odds, s.variant
  limit 20
$$;

revoke all on function public.slip_teasers() from public;
grant execute on function public.slip_teasers() to anon, authenticated, service_role;
