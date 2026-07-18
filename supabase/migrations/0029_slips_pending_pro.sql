-- Owner decision 2026-07-18 (reversing the 0026 free-tier flip after first tester feedback):
-- ALL pending slips — the daily targets and The Banker alike — are Pro-only before kickoff.
-- The settled record of every tier stays public; the honesty contract protects the RECORD,
-- not the pre-match picks. "The next call is the mystery; the past calls are the proof."

drop policy "slips_read_tiered" on public.daily_slips;

create policy "slips_pending_pro" on public.daily_slips
  for select to anon, authenticated
  using (status <> 'pending' or public.is_pro());
