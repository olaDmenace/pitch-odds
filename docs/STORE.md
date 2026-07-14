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
- **Privacy policy URL:** https://pitch-odds.vercel.app/privacy (update on TLD)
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
