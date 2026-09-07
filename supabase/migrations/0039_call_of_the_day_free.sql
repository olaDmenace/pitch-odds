-- The Call of the Day (target_odds = 1) becomes free before kickoff.
--
-- Owner decision 2026-09-08. This narrows — it does not undo — the 0029 decision of
-- 2026-07-18, which put ALL pending slips behind Pro after early tester feedback. That was
-- taken when every tier was an accumulator; a single-leg tier did not exist. Exactly one
-- tier opens up:
--
--   free while pending : Call of the Day (1) — one leg, >= 70%, lands ~7 days in 10
--   Pro while pending  : The Banker (2), the 3x/5x accumulators, best-available (0)
--   public once settled: every tier, wins and losses — unchanged, the honesty contract
--
-- Why: at 23 accounts and one active subscription there is no revenue to cannibalise, and a
-- signed-out visitor currently sees NO pending slip at all — no daily reason to return, only
-- a record of calls they were never shown. The Call of the Day pays ~1.5x, so nobody
-- subscribes for it and nobody builds a habit on it; its job is to let someone watch the
-- model be right, in public, before kickoff, day after day. That is the argument for the
-- paid desk, made with evidence instead of copy — and today it sits locked behind the very
-- thing it exists to sell.
--
-- Reversible in one policy if signups don't move.

drop policy if exists "slips_pending_pro" on public.daily_slips;

create policy "slips_pending_pro" on public.daily_slips
  for select to anon, authenticated
  using (status <> 'pending' or target_odds = 1 or public.is_pro());
