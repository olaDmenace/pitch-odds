-- Thin-slate fallback: target_odds = 0 marks the "best available" slip — built only when none
-- of the 5/10/20 targets was honestly reachable, published with its real combined odds.
alter table public.daily_slips drop constraint daily_slips_target_odds_check;
alter table public.daily_slips add constraint daily_slips_target_odds_check check (target_odds in (0, 5, 10, 20));
