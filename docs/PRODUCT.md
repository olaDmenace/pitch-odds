# PitchOdds Pro — product layer spec

Agreed with the owner on 2026-07-08. This branch (`product`) carries the whole build; it deploys
only when everything below is done and tested on Vercel preview URLs. Migrations for product
tables are **additive-only** so they can be applied to the shared database without affecting the
live site.

## Tiers

**Free (public, no login)**
- All competitions OUTSIDE the top 5: full predictions (1X2, O/U 2.5, BTTS, scorelines,
  AI reasoning) — unchanged from today.
- Top-5 leagues (Premier League 2021, La Liga 2014, Bundesliga 2002, Serie A 2019,
  Ligue 1 2015), **pre-match**: BTTS value only + upgrade CTA.
- **Post-kickoff, everything is public for every league** — full probabilities enter the
  results and calibration record exactly as today. The gate is pre-match only; the track
  record is never paywalled. This is the honesty contract and is non-negotiable.
- Results, calibration, about, API (current limits): unchanged and public.

**Pro — flat subscription (single tier)**
- Full pre-match access to the top-5 leagues.
- Daily delivery: Telegram Pro group (and later email digest) for followed leagues.
- Follows synced across devices (server-side, replaces localStorage when signed in).
- Historical archive + CSV export.
- Model depth pages (team attack/defence ratings, full scoreline matrices).
- Higher API rate limits + historical endpoints.

Open items (decide during build):
- Champions League (2001): gate with the top 5 or keep free? Leaning gated.
- "Featured free match": one fully-open top-5 match per day as the shop window. Build behind a
  config flag; default TBD.
- Pricing: ~$5/mo or ~$39/yr equivalent; final NGN/USD pricing set in Flutterwave.

## Stack decisions

- **Auth:** Supabase Auth — magic link + Google OAuth, no passwords. `profiles` table (RLS:
  owner-only). Login surfaces only on Pro features; every existing page works logged-out.
- **Billing:** **Flutterwave** (cross-border collection, local payout). Payment plan + hosted
  checkout; webhook route (`/api/billing/webhook`, signature-verified) writes a `subscriptions`
  row; entitlement = active subscription. Service-role key never in the browser (unchanged).
- **Entitlement:** one server-side `isPro(userId)` helper; UI gating derives from it only.
- **Telegram:**
  - Free public channel: pipeline step posts a daily briefing (top fixtures, calibrated
    probabilities, link) and a WEEKLY HONEST RECAP including misses. Never framed as
    tips/signals — "signals" wording is banned.
  - Pro group: bot approves join requests against active subscriptions; revokes on lapse.

## Hard rules carried over
- No value bets, no tips, no "signals" — ever. No ads — ever.
- Web app stays read-only vs the model; Python jobs remain the only writers (billing webhook is
  the one new writer, via its own service path).
- Time-series discipline and public post-hoc scoring are untouched by gating.

## Build phases
1. Auth (Supabase Auth + profiles).
2. Entitlements + pre-match gating UI (config-flagged featured match).
3. Flutterwave checkout + webhook + subscriptions.
4. Pro perks v1: follows sync, Telegram Pro group.
5. Free Telegram channel (can ship first as pure marketing).
