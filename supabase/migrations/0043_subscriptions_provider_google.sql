-- Google Play Billing lands (2026-12-25): a third gateway next to Flutterwave and Apple.
-- The RevenueCat webhook records Play purchases as provider 'google'. Entitlement (is_pro)
-- stays provider-blind: an active row is an active row.
--
-- The old check was created inline in 0034, so it is dropped by what it checks, not by a
-- guessed name. Safe to run twice.

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.subscriptions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%provider%'
  loop
    execute format('alter table public.subscriptions drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.subscriptions
  add constraint subscriptions_provider_check
  check (provider in ('flutterwave', 'apple', 'google', 'admin'));
