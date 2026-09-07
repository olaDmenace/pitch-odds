-- Call of the Day (target_odds = 1): the model's single strongest call of the day, one leg.
--
-- Owner decision 2026-09-07: "we shouldn't design to lose most days — optimise for people
-- winning". Land rate is set by the odds, so the only honest lever is SHORTER odds: one leg
-- at >= 70% model probability lands about 7 days in 10, where a 3x accumulator lands 1 in 3
-- by arithmetic. This is the tier that makes the app feel like it works, and it costs
-- nothing in honesty — it is the same model, the same public settlement, a shorter ticket.
--
-- No existing tier is retired or demoted — the 5x stays exactly as it is, for people who
-- want the bigger ticket.

alter table public.daily_slips drop constraint if exists daily_slips_target_odds_check;
alter table public.daily_slips
  add constraint daily_slips_target_odds_check check (target_odds in (0, 1, 2, 3, 5, 10, 20));

-- ACCESS (corrected 2026-09-08): the Call of the Day is Pro-only while pending, like every
-- other tier. An earlier draft of this file claimed it was public — that was wrong. Migration
-- 0026 gated only the Banker, but 0029_slips_pending_pro.sql superseded it and gated ALL
-- pending slips (owner decision, commit 8593c6c):
--   using (status <> 'pending' or public.is_pro())
-- Settled slips of every tier stay public, which is the honesty contract.
--
-- Whether the Call of the Day should instead be FREE while pending is an open product
-- question, not an oversight: a single high-probability call that lands ~72% of the time is
-- the strongest daily-habit and acquisition hook the product has, and the settled record
-- proves it either way. Changing it means one new policy; it is deliberately NOT changed
-- here, because 0029 was a considered decision and reversing it is the owner's call.
