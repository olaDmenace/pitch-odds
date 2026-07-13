# Product decisions — locked before the membership build (2026-07-13)

Owner-confirmed adjustments to the spec on the `product` branch (docs/PRODUCT.md). These
override the spec where they differ.

1. **Payments: Flutterwave** (not Paystack). Wire subscription billing + webhook →
   `subscriptions` table → RLS entitlements. Owner creates the Flutterwave account and
   provides the secret key + webhook hash when billing lands (stage ②).
2. **Referral links are in scope.** Each member gets a referral code (`profiles.referral_code`)
   and a shareable link; signups store `referred_by`; rewards TBD at stage ② (default
   proposal: one free Pro month per converted referral, capped). Schema lands with stage ①
   so history is complete from the first signup.
3. **Admin dashboard is part of stage ①**: `/admin` behind Supabase Auth + `role = 'admin'`,
   housing the usage stats (moved from the public-but-unlinked `/stats`), pipeline health
   (freshness, reasoning coverage, odds-capture counts, rollup heartbeat), and later member/
   subscription management. `/stats` redirects into `/admin` once live.
4. **One Supabase project** (the existing `pitchodds`). "Two dashboard clicks" = two small
   settings inside its single dashboard when stage ① starts: (a) Authentication → confirm the
   Email provider (magic link/OTP) is enabled; (b) optionally paste Google OAuth credentials
   for one-tap sign-in. Nothing new is provisioned.
5. **No provider branding on the site** (owner's call, informed of football-data.org's
   attribution clause). Follow-up on the roadmap: migrate fixtures/results ingestion to
   odds-api.io (already keyed and in production for odds) to remove the dependency — fold the
   provider decision into the stage ② commercial-data review.
6. **Sequence:** ① Auth + roles + /admin (+ referral schema) → ② membership + Flutterwave +
   Pro gating (+ referral rewards) → ③ Expo wrap (same Supabase Auth + APIs; store-review
   posture: "statistics/information", never betting advice).
