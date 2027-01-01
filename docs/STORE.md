# Store submission pack (Phase 6)

## Positioning (both stores)
Category: **Sports**. The app is *statistics & information*: calibrated pre-match probabilities
with a public accuracy record. **No wagering, no bet placement, no odds-comparison-for-betting,
no tips.** "Never betting advice" appears in-product.

Content-rating questionnaires: answer **No** to real-money gambling and simulated gambling.
Bookmaker odds shown are contextual market information (like a newspaper), not actionable
betting functionality — if a reviewer pushes back, the odds section can be feature-flagged off
for store builds.

## Monetization answers
In-app purchases: **none** (Netflix model — membership exists but is neither purchasable nor
linked from the app). Apple 3.1.1 / Play billing: compliant because the app sells nothing.

## Listing copy (draft)
- **Name:** PitchOdds — Football Predictions
- **Subtitle:** Honest football probabilities
- **Description opener:** Calibrated match probabilities for 12 competitions — with the model's
  reasoning shown and every prediction scored publicly. We publish our misses. We never sell tips.
- **Keywords:** football, predictions, statistics, probabilities, EPL, la liga, serie a
- **Privacy policy URL:** https://pitchodds.app/privacy
- **Support contact:** oladmenace@gmail.com

## Build/submit
- `eas build --platform all --profile production` then `eas submit`.
- iOS needs Apple Developer Program; Android needs Play Console ($25 once).
- Android push in production requires Firebase Cloud Messaging credentials: create a Firebase
  project → add app.pitchodds.mobile → download google-services.json into mobile/ →
  `eas credentials` to upload the FCM V1 service account. iOS push credentials are auto-managed
  by EAS with the Apple account. (~15 min, needed before push works in store builds.)

## Data-safety forms
Collected: email (account), approximate usage analytics (anonymous). Not sold, not shared for
ads, no tracking across apps. Deletion: by email request (in-app statement present on Account).

---

## Review history — what each rejection actually meant (iOS 1.0.0)

Four submissions, three rejections. Every rule below is now a **standing requirement**: check
it before any future submission, on either store.

| Date | Cited | Real cause | Fix |
|---|---|---|---|
| 2026-08-13 | 3.1.1 | Pro membership accessible in-app but not purchasable in-app. The "Netflix model" (web-only sales) only covers reader apps — sports analytics doesn't qualify | Built Apple IAP via RevenueCat: `pro_monthly` (auto-renewable) + `weekend_pass_1` / `season_pass_1` (consumables) |
| 2026-08-17 | 3.1.1 | The IAP shipped, but RevenueCat's `default` offering had **zero packages**, so the app rendered no purchase buttons — the reviewer saw the same emptiness we did | Products attached to packages; app now falls back to fetching products **directly from StoreKit by id** so a dashboard misconfiguration can never blank the purchase screen again |
| 2026-12-28 | 2.1(b), 5.1.1(v) (iPad Air, build 1.1.0 (8)) | (a) "when we tried to make an in-app purchase... no action followed"; (b) the reviewer did not find account deletion and asked for a screen recording of it | Cause of (a) not established: the Paid Apps Agreement is active and the 5 Dec sandbox purchase worked. A closed or failed store sheet now always leaves a line on screen. (b) deletion was already in the app (signed-in Account tab); the signed-out screen now says where it is. Reply needs a recording from a real iPhone: sign in, scroll to Delete account, confirm twice. Not resubmitted yet. |
| 2026-08-25 | 2.1(b), 2.3.6, 5.1.1(v) | (a) IAPs were never *submitted* — an App Review screenshot is mandatory before they can be; (b) age rating said no gambling; (c) the app told users to email us to delete their account | (a) screenshots added + products attached to the version; (b) **Gambling = Yes**; (c) real in-app deletion |

### Standing requirements
1. **Age rating: "Gambling" = Yes.** Apple's rule covers apps carrying *"tips, tools,
   predictions or other information related to real money gambling"* — that is us, even
   though we facilitate no wagering. Keep the 18+ override.
2. **In-app purchases must be submitted *with* the binary** — each needs an App Review
   screenshot (`Desktop/pitchodds-screenshots/iap-review/`, 1242×2208) and must be attached
   to the version, or review stops at 2.1(b).
3. **Account deletion must be initiated in-app** (5.1.1(v)) — never "email us". Backed by
   `delete_own_account()` (migration 0036), verified end-to-end 2026-08-27. Apple wants a
   screen recording of the flow in App Review Information.
4. **Subscription disclosures belong in the description** — title, length, price, renewal
   terms, plus Terms of Use (EULA) and Privacy Policy links. Block lives in `MARKETING.md`.
5. **A reviewer must be able to sign in.** Sign-in is email OTP, which reviewers cannot
   receive — so the demo account uses a *publicly readable* inbox
   (`pitchodds-review@yopmail.com`, code readable at yopmail.com) and the signed-out Account
   tab shows membership prices without an account. Gating the only purchase surface behind
   OTP sign-in is the most likely reason the first two 3.1.1 rejections happened at all.
   Since 2026-12-02 the demo account also has a **fixed code** that does not depend on email:
   it is that account's Supabase password, typed into the code box ("I already have a code").
   Quote it in the App Review notes; never write it in this repo (the repo is public).
6. **Never write "managed on our website"** in app or store copy now that IAP exists — false,
   and reads as steering.
7. **Terms of Use, Privacy Policy and Restore are shown on the purchase screen even when the
   store returns no products** (3.1.2(c)). If the products are not attached to the version,
   they do not load for the reviewer; the links must not disappear with the buttons. Every
   "Pro feature" line elsewhere in the app links to the Account tab and says no account is
   needed (5.1.1(v)).

## Google Play (first listing, 2026-12-05)

**Live since 2026-12-25:** https://play.google.com/store/apps/details?id=app.pitchodds.mobile
The website links to it from the footer, the home page rail (`AppCard.tsx`), a bar shown to
Android browsers only (`AndroidAppBar.tsx`), the About FAQ, the web manifest, `llms.txt` and
the site's structured data. The link lives once, as `PLAY_STORE_URL` in `web/lib/seo.ts`. The
site may point to the app; the app must still never point to the site as a place to pay.

Package `app.pitchodds.mobile`, type App, free. A new personal developer account must run a
closed test before it can apply for production.

- **The Android app sells Pro through Google Play Billing** once the over-the-air update that
  carries `extra.rcAndroidKey` is published (key set 2026-12-27; setup and its state are in
  `docs/IAP-SETUP.md`). Same three products as iOS (`pro_monthly`, `weekend_pass_1`,
  `season_pass_1`). Keep subscription prices and renewal terms out of the Play description;
  the purchase flow shows them. Never the website as a place to pay (Play's payments policy
  forbids steering). A binary with no store key still sells nothing and mentions the 3 free
  Pro passes only (`iapAvailable()` in `mobile/lib/iap.ts`).
- **Play has its own review account**, separate from Apple's so that Apple's reviewer still
  sees the buy buttons after signing in: `pitchodds-play-review@yopmail.com`. It has a fixed
  code (its Supabase password, typed into the code box after "I already have a code") and Pro
  until 2027-12-31 through `profiles.pro_pass_until`; it has no subscription row. Extend the
  date before it lapses. The code goes in Play Console's App access form only, never in this
  repo.
- **App access:** "some functionality is restricted" (Pro features), with that account.
- **Account deletion URL:** https://pitchodds.app/delete-account (Data safety form).
- **Data safety:** email (optional account), followed teams, push token. No ads, no analytics
  or crash-reporting SDK, no advertising ID. The privacy policy must keep matching this.
  **Usage counts (2027-01-01):** the app has first-party usage counts (`docs/ANALYTICS.md`,
  "In-app usage"). Play: App activity → App interactions (collected, not shared, Analytics,
  not ephemeral, required) was added and sent for review on 2027-01-01, and the update went
  out to Android only. iOS: still held. Add Usage Data → Product Interaction (Analytics, not
  linked, no tracking) to the App Privacy answers first, then publish to iOS.
- **Push on Android is unconfirmed** (checked 2026-12-28). The store build does register
  devices: `push_tokens` holds Android rows, the newest from 2026-12-26, so the Firebase
  config is in the binary. What nobody has confirmed is delivery, which needs the FCM V1
  service account key uploaded to EAS (expo.dev, project credentials, Android; a key file,
  so the owner uploads it). Until 2026-12-28 `send_push.py` counted every batch Expo answered
  200 as sent and never read the per-message tickets, so a refusal looked like success. It
  now logs each refusal by reason (`expo refused N message(s): InvalidCredentials ...` means
  the key is missing) and removes dead tokens. Read the push step of the next pipeline run,
  then update this line. Until delivery is confirmed, leave kickoff alerts out of the Play
  description; the in-app tour leaves them out on Android too (`KICKOFF_ALERTS` in
  `mobile/lib/tour.ts`).
- **Content rating:** no real-money or simulated gambling, but the app references betting
  odds. Target audience 18+.

### Play Console quality notices on build 5 (1.1.0), read 2026-12-27

All three need a new Android build; none can be fixed over the air.

- **DEX code optimization, obfuscation 2% (fix by Feb 2027, can limit visibility).** Build 5
  shipped without R8. `expo-build-properties` now sets `enableMinifyInReleaseBuilds` and
  `enableShrinkResourcesInReleaseBuilds` in `mobile/app.json`, so the next production build
  is minified. R8 can strip code a library reaches by reflection: install a minified
  `preview` build on a phone and walk every tab, sign-in, push and the purchase screen
  before submitting.
- **Deprecated edge-to-edge APIs (Android 15).** Comes from libraries setting status and
  navigation bar colours, not from our code (`expo-status-bar` only sets the icon style).
  Rebuilding on current SDK 57 patch releases is the whole fix; no deadline given.
- **Orientation and resizability on large screens (Android 16).** The app is locked to
  portrait (`orientation` in `app.json`) and is phone-only by design. Android 16 ignores the
  lock on tablets and foldables only. Left as is: unlocking would let phones rotate into
  layouts that were never designed. Revisit if tablet installs appear.
