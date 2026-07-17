-- The Banker (target_odds = 2): a short, high-probability slip (2 legs, model >= 72% each)
-- that lands most days — the Pro tier of the slips product. Access model flips with it:
-- pending 5/10/20/best-available slips become FREE (top-of-funnel daily habit), the pending
-- Banker is Pro-only, and every settled slip of every tier stays public (honesty contract).

alter table public.daily_slips drop constraint daily_slips_target_odds_check;
alter table public.daily_slips
  add constraint daily_slips_target_odds_check check (target_odds in (0, 2, 5, 10, 20));

drop policy "slips_public_when_settled" on public.daily_slips;

-- Everyone reads settled slips and pending free-tier slips; a pending Banker needs is_pro().
-- Explicit `to anon, authenticated` — the 0023 lesson.
create policy "slips_read_tiered" on public.daily_slips
  for select to anon, authenticated
  using (status <> 'pending' or target_odds <> 2 or public.is_pro());
