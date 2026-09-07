-- Call of the Day (target_odds = 1): the model's single strongest call of the day, one leg.
--
-- Owner decision 2026-09-07: "we shouldn't design to lose most days — optimise for people
-- winning". Land rate is set by the odds, so the only honest lever is SHORTER odds: one leg
-- at >= 70% model probability lands about 7 days in 10, where a 3x accumulator lands 1 in 3
-- by arithmetic. This is the tier that makes the app feel like it works, and it costs
-- nothing in honesty — it is the same model, the same public settlement, a shorter ticket.
--
-- Free and public while pending, like the 3x/5x tiers: it is the daily habit and the proof.
-- The Banker (2) remains the Pro tier. No existing tier is retired or demoted — the 5x stays
-- exactly as it is, for people who want the bigger ticket.

alter table public.daily_slips drop constraint if exists daily_slips_target_odds_check;
alter table public.daily_slips
  add constraint daily_slips_target_odds_check check (target_odds in (0, 1, 2, 3, 5, 10, 20));

-- The read policy already does the right thing: only a PENDING Banker (2) is gated, so a
-- pending Call of the Day is readable by anon. Restated here so the intent is on the record.
--   using (status <> 'pending' or target_odds <> 2 or public.is_pro())
