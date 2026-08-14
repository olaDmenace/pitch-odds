# Apple In-App Purchase setup (App Review 3.1.1)

Why this exists: App Review rejected 1.0.0 (3) because a Pro account can access membership
content in the app while membership isn't purchasable in the app (guideline 3.1.1 /
3.1.3(b)). The fix: one auto-renewable "Pro Monthly" subscription sold via StoreKit,
managed through RevenueCat, granted server-side into the same `subscriptions` table
Flutterwave uses. Web pricing and Flutterwave are untouched.

Code already in place (2026-08-13): `mobile/lib/iap.ts` (OTA-safe wrapper),
Account-tab purchase UI with restore + legal links, `web/app/api/billing/revenuecat`
webhook, migration `0034_subscriptions_provider.sql`. Waiting on the console steps below.

## Owner steps (in order)

### 1. Paid Applications Agreement — gates everything, start first
App Store Connect → **Business** (or Agreements, Tax, and Banking) → accept the **Paid
Applications** agreement → add bank account + tax forms. Apple approval can take days.
While there: apply to the **App Store Small Business Program** (developer.apple.com →
Small Business Program) — drops Apple's commission from 30% to 15%.

### 2b. Create the two passes (Consumables)
Passes are one-time purchases with server-managed expiry — they live under
**Monetization → In-App Purchases** (NOT the Subscriptions section). Apple no longer
offers the legacy "Non-Renewing Subscription" type to new apps; **Consumable** is the
correct modern type for a re-purchasable time pass (RevenueCat still reports it as
NON_RENEWING_PURCHASE, so the webhook is unchanged):
- **+ Create** → Type: **Consumable**
  - Weekend: reference `Weekend Pass`, **Product ID `pro_weekend`**, price nearest ₦5,000,
    display name `Weekend Pass`, description `Everything in Pro for 3 days.`
  - Season: reference `Season Pass`, **Product ID `pro_season`**, price nearest ₦150,000,
    display name `Season Pass`, description `Everything in Pro for the whole season — one
    payment, no renewals.`
- Same review screenshot/notes as the monthly. Product IDs are hard-wired in the webhook
  (`pro_weekend` = 3 days, `pro_season` = 10 months) — type them exactly.
- In RevenueCat (step 4): add both products, and add them to the `default` offering as
  **custom packages** (any identifier — the app matches by product id). Do NOT attach the
  passes to the `pro` entitlement (non-renewing purchases never expire in RevenueCat's
  eyes; our webhook owns their expiry).

### 2. Create the subscription in App Store Connect
My Apps → PitchOdds → **Monetization → Subscriptions**:
- Subscription Group: create one, reference name `PitchOdds Pro`.
- Inside it, create an **Auto-Renewable Subscription**:
  - Reference name: `Pro Monthly` · **Product ID: `pro_monthly`** (exactly this)
  - Duration: 1 month
  - Price: pick the tier closest to ₦20,000 for the Nigeria storefront (set your base
    price and let Apple derive other storefronts; review the NGN figure explicitly)
  - Localization (English): display name `PitchOdds Pro`, description e.g. `Today's slips
    before kickoff, The Banker, live win probabilities, the full scoreline board, kickoff
    alerts.`
  - Review information: screenshot of the Account tab + a note that content is statistics,
    never betting advice.
- Also fill **App Information → Subscription Terms of Use** if prompted (link
  https://pitchodds.app/terms).

### 3. Create the In-App Purchase key (for RevenueCat)
App Store Connect → **Users and Access → Integrations → In-App Purchase** → generate an
In-App Purchase key → download the `.p8` (one-time download), note the Key ID and Issuer ID.

### 4. RevenueCat (free tier)
app.revenuecat.com → create account → New Project `PitchOdds`:
- **Add app**: Apple App Store, bundle ID `app.pitchodds.mobile`; upload the `.p8` from
  step 3 with its Key ID + Issuer ID.
- **Entitlements**: create `pro`.
- **Products**: import/add `pro_monthly`, attach it to the `pro` entitlement.
- **Offerings**: the `default` offering with a Monthly package pointing at `pro_monthly`.
- **API keys**: copy the **Apple public SDK key** (`appl_…`) → goes into
  `mobile/app.json` → `extra.rcIosKey`.
- **Integrations → Webhooks**: URL `https://pitchodds.app/api/billing/revenuecat`,
  Authorization header value = a long random string you generate → the same value goes
  into Vercel env `REVENUECAT_WEBHOOK_SECRET`.

### 5. Hand Claude the two values
`appl_…` SDK key + the webhook secret. Claude then: fills `rcIosKey`, sets the Vercel env,
builds (`eas build`), submits, and replies to App Review.

## Review-reply talking points (Resolution Center)
"We have added an auto-renewable In-App Purchase subscription (Pro Monthly) offering the
same Pro membership that was previously only available on our website, satisfying
3.1.3(b). Restore Purchases and Terms/Privacy links are present on the purchase screen.
A free account with 3 free Pro passes remains available for reviewing Pro surfaces."

## Notes
- Entitlement stays server-side: RevenueCat webhook → `subscriptions` row
  (`provider='apple'`) → the existing `is_pro()`; the app never self-grants.
- Purchases are keyed to the Supabase profile id via `Purchases.logIn`, so web and app
  see the same membership.
- The IAP code is OTA-safe: binaries without the native module (current TestFlight build)
  show the neutral membership line instead of crashing.
- Google Play later: same RevenueCat project, Play billing + `provider='google'`.
