-- Apple IAP lands (App Review 3.1.1, 2026-08-13): subscriptions can now come from two
-- gateways. `provider` distinguishes them so billing flows never cross wires — Flutterwave
-- renewal nudges must not target Apple subscribers and vice versa. Entitlement (is_pro)
-- is provider-blind by design: an active row is an active row.

alter table public.subscriptions
  add column if not exists provider text not null default 'flutterwave'
  check (provider in ('flutterwave', 'apple', 'admin'));
