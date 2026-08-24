-- Slip tiers rebalanced (owner decision 2026-08-22): retire the 10x/20x lottery tickets,
-- add a 3x tier, and allow up to TWO slips per tier per day on deep slates (disjoint
-- matches, same thresholds). The Banker stays singular. Settled 10x/20x rows remain on the
-- public record untouched — history is never edited, so the check keeps allowing them.

alter table public.daily_slips
  add column if not exists variant smallint not null default 1 check (variant in (1, 2));

alter table public.daily_slips drop constraint if exists daily_slips_target_odds_check;
alter table public.daily_slips
  add constraint daily_slips_target_odds_check check (target_odds in (0, 2, 3, 5, 10, 20));

alter table public.daily_slips drop constraint if exists daily_slips_slip_date_target_odds_key;
alter table public.daily_slips
  add constraint daily_slips_slip_date_target_odds_variant_key unique (slip_date, target_odds, variant);
