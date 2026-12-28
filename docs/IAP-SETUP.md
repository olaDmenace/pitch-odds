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

# Google Play Billing setup (Android)

Code in place since 2026-12-25 and **dormant until `extra.rcAndroidKey` is set** in
`mobile/app.json`: `mobile/lib/iap.ts` sells on whichever platform has a RevenueCat key, the
purchase screen names the right store account, the webhook records Play purchases as
`provider='google'` (migration `0043_subscriptions_provider_google.sql`). The Play binary
(1.1.0) already contains the RevenueCat module and the billing permission, so switching it
on is an over-the-air update, not a new build.

## State on 2026-12-27

Done: payments profile (individual, Nigeria; the bank payout method awaits Google's
approval), the three Play products active at ₦20,000 / ₦5,000 / ₦150,000, the 15% service
fee enrolment, the RevenueCat Play app with its three products (no entitlement or offering,
same as iOS: the app looks products up directly), migration 0043 applied, the service
account `revenuecat@pitchodds-app.iam.gserviceaccount.com` (Firebase project `pitchodds-app`;
Pub/Sub Editor + Monitoring Viewer; invited in Play Console with app-information,
financial-data and order-management permissions), and `extra.rcAndroidKey` in `app.json`.

2026-12-28: the JSON key is uploaded, RevenueCat shows "Valid credentials", and the OTA that
switches Android purchases on is published (production channel, runtime 1.1.0).

Real-time developer notifications (step 5) are connected as well: Play Console sends to the
Pub/Sub topic `projects/pitchodds-app/topics/Play-Store-Notifications` (Monetization setup;
`google-play-developer-notifications@system.gserviceaccount.com` holds Pub/Sub Publisher on
the topic), and RevenueCat shows "Connected to Google" and received the test notification.
Still open: a test purchase with a licence tester (not yet run, so the Play purchase path is
unproven end to end).

## Owner steps (in order)

### 1. Payments profile
Play Console → **Setup → Payments profile**: create or link a Google payments merchant
account (bank account, tax details). Nothing can be priced without it.

### 2. Create the three products — ids must match iOS exactly
Play Console → PitchOdds → **Monetize with Play**:
- **Subscriptions → Create subscription**: Product ID **`pro_monthly`**, name `PitchOdds
  Pro`. Add one **base plan**: ID `monthly`, auto-renewing, billed monthly, price nearest
  ₦20,000 for Nigeria (let Play derive the other countries, review the NGN figure). Activate
  the base plan.
- **One-time products → Create**: **`weekend_pass_1`** (`Weekend Pass`, nearest ₦5,000) and
  **`season_pass_1`** (`Season Pass`, nearest ₦150,000). Activate both. They are bought
  again and again, so they must stay **consumable** in RevenueCat (step 4).
The app matches `pro_monthly` with any base plan id; the pass ids are hard-wired in the
webhook (`weekend_pass_1` = 3 days, `season_pass_1` = 304 days).

### 3. Service account for RevenueCat
Follow RevenueCat's "Google Play service credentials" guide: create a service account in
Google Cloud, enable the Google Play Android Developer API and the Play Developer Reporting
API, invite the service account in Play Console → **Users and permissions** with the
financial-data and order-management permissions, download its JSON key. The key is a
secret: it goes into RevenueCat only, never into this repo. Google can take up to 36 hours
to honour new credentials.

### 4. RevenueCat (the existing `PitchOdds` project)
- **Add app → Google Play Store**, package `app.pitchodds.mobile`, upload the JSON key.
- **Products**: import `pro_monthly:monthly`, `weekend_pass_1`, `season_pass_1`. Attach
  only the subscription to the `pro` entitlement (same rule as iOS: our webhook owns the
  passes' expiry). Leave the two passes as consumable.
- **Offerings → default**: add the Play products to the same Monthly and custom packages
  the iOS products sit in.
- The webhook is already configured for the project; Play events arrive at the same URL
  with `store: PLAY_STORE`.
- **API keys**: copy the **Google public SDK key** (`goog_…`).

### 5. Real-time developer notifications (recommended)
RevenueCat's Play app settings show a Google Cloud Pub/Sub topic; paste it in Play Console →
**Monetization setup → Real-time developer notifications**. Renewals and cancellations then
reach us in seconds instead of hours.

### 6. Hand Claude the `goog_…` key
It is a public SDK key (the iOS one is already in `app.json`). Claude then sets
`extra.rcAndroidKey`, updates the store notes in `docs/STORE.md`, publishes the OTA, and
checks a test purchase end to end with a licence tester (Play Console → **Setup → Licence
testing**: add the tester's Google account so the purchase is free).

### 7. Play Console declarations that change when the app starts selling
- Store listing: the app now "contains in-app purchases" (Play shows this by itself once
  products are active).
- Keep prices and renewal terms out of the description; they are shown in the purchase flow.
- The Play review account keeps Pro through `profiles.pro_pass_until`, so the reviewer sees
  Pro content; the buy buttons are visible signed out, on the Account tab.

## Notes (Android)
- A buyer without an account is Pro on the device that holds the Play receipt; signing in
  moves the purchase to their account, exactly as on iOS.
- Never point Android users to the website to pay, with or without Play Billing.
