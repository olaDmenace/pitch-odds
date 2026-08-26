# PitchOdds — Marketing Pack (banner + store listings)

Domain decision: **pitchodds.app** (gambling-neutral TLD; protects store review posture, ad
eligibility, and email deliverability). Update URLs here once DNS is live.

---

## 1. Print banner — copy

### Primary layout (headline-led)
- **Headline:** `KNOW THE REAL ODDS.`
- **Subheadline:** `Honest football predictions — every hit and every miss, published.`
- **Feature row (3 items, icon + word):**
  - 📊 `Calibrated probabilities` — 1X2 · Over/Under · BTTS · live in-play
  - 🧾 `A public track record` — every prediction and every Daily Slip scored, misses included
  - ⚖️ `Model vs Market` — see where our numbers differ from the bookmakers'
- **Call to action:** `Download the app · pitchodds.app` + QR code (link to the site; swap to
  store link post-launch)
- **Footer strip (small, mandatory):** `Statistics & information — never betting advice. 18+`

### Alternative headlines (pick per audience/placement)
1. `NO SURE ODDS. JUST HONEST ONES.` — direct shot at tipster culture; strongest for Nigeria.
2. `THE MODEL THAT SHOWS ITS WORKING.` — analytics-forward crowd.
3. `WE PUBLISH OUR MISSES.` — maximum differentiation; pairs with the track-record stat.
4. `BEFORE YOU STAKE, KNOW THE NUMBERS.` — serious-bettor utility framing (keep the footer
   disclaimer prominent with this one).

### Optional proof line (use real, current numbers only — refresh before print)
`Beats naive baselines in 10/10 leagues · tracks within ~1% of the market · every result public`

### Words that must NEVER appear on any PitchOdds material
"sure odds", "sure wins", "guaranteed", "fixed", "tips/tipster", "cash out", "win big",
bookmaker logos, betting-slip imagery, money/dice/casino imagery.

---

## 2. Banner style guide (for the designer)

**Brand essence:** a calm, confident data product in a market that screams. Dark, precise,
uncluttered. If it looks like a betting flyer, it's wrong.

### Color (exact hex — no substitutions)
| Role | Hex | Usage |
|---|---|---|
| Background | `#070707` | Full-bleed page background (never white) |
| Surface/panels | `#1b1b19` | Cards/blocks, 1px border `#2a2a27`, radius ~16px |
| **Lime (primary)** | `#c6f135` | Headline accent word, CTA button, the tallest bar |
| Blue | `#4f86ff` | Middle bar, secondary accents (draws) |
| Red/coral | `#ff5a4d` | Shortest bar, away accents — sparingly |
| Ink (text) | `#f4f4ef` | All primary text |
| Muted | `#9a9a93` | Secondary text, footer/disclaimer |
| On-lime text | `#000000` | Text sitting on lime (CTA label) |

### Logo & mark
- Wordmark: `Pitch` in ink + `Odds` in lime, extra-bold, tight tracking.
- Mark: three ascending rounded bars — red (short), blue (mid), lime (tall) — the brand's
  "probability bars". Master file: `web/public/brand/icon-1024.png`; source `web/app/icon.svg`.
- The bars motif may be enlarged/cropped as a background graphic at low opacity (~8-12%).

### Typography
- Display/headlines: **Bricolage Grotesque** (Google Fonts), ExtraBold, tight leading (~0.98),
  sentence case or ALL CAPS for the headline only.
- Body/UI: **Space Grotesk**, Regular/Medium.
- Numerals: use tabular figures where numbers align (probabilities, stats).

### Layout rules
- Dark canvas, generous negative space; one lime accent zone maximum per panel.
- Probability-bar motif (horizontal tri-color bar: lime/blue/red segments) may underline the
  headline — this is the product's signature visual.
- CTA: lime pill, black bold label, generous padding. QR in a white-padded tile (scannability).
- Disclaimer strip always present, muted grey, small but legible (min 18pt on large-format).
- No gradients, no drop shadows, no stock photos of cheering crowds or cash.

### Tone
Confident, plain-spoken, a little dry. We say "misses included" without flinching. Never
hype, never promises, never exclamation marks in body copy.

---

## 3. Product facts & pricing — the source of truth for every design

_Current as of 2026-07-31. Prices are **admin-set and can change** — before printing any
number, confirm against the live pricing section at pitchodds.app (scroll to "Free for
everyone. Pro for the obsessed.")._

### The access model in one line
Everything that proves we're honest is **free forever**; the analyst's desk on top is
**Pro** — and every new account gets **3 free Pro passes** to taste it.

### Free — ₦0, forever (the product's whole argument)
- Calibrated 1X2 / Over-Under 2.5 / BTTS probabilities for every match, with the model's
  written reasoning in plain language
- The full public track record and calibration pages — every miss included
- Live scores, the two most likely scorelines, The Mix, settled slip record (all tiers)
- Telegram public channel, push digest, weekly email
- **3 free Pro passes on signup** — each pass = one tap = **24 hours of the full Pro desk**,
  no card required. This is the headline conversion hook: lead with it on signup-focused
  designs ("Try everything Pro. Free. Three times.")

### Pro — three ways to buy (Flutterwave, NGN)
| Plan | Price | What it is |
|---|---|---|
| **PitchOdds Pro** | **₦20,000 / month** | The standard membership |
| **Weekend Pass** | **₦5,000** | Everything in Pro for 3 days — built for a big match weekend |
| **Season Pass** | **₦150,000** | Everything in Pro for the whole season (10 months for the price of 7.5, one payment, no renewals) |

Pro unlocks: today's slips **before kickoff** (3x and 5x combined odds, up to two of each), **The Banker** (the
short high-probability daily slip), live in-play win probabilities, the full scoreline
board + heatmap, Model vs Market, bookmaker odds snapshots, kickoff alerts for followed
teams, and the members-only Telegram channel.

Also real: **promo codes** (admin-issued, redeemable on the account page) and the
**referral program** — every member has a link; friends who go Pro earn the referrer a
10% commission, for as long as they stay.

### Sign-up flow (for any design that points at onboarding)
Email → 6-digit one-time code — no password, no social logins. Same account works on the
website and the iOS app. **Membership is now purchasable in both places**: Flutterwave on
the web, Apple In-App Purchase in the iOS app (shipped 2026-08-24 for App Review 3.1.1) —
one account, one entitlement, whichever way it was bought. App-screen mockups may show the
in-app purchase buttons; web mockups keep the Flutterwave checkout.

### Account deletion (must appear wherever we describe the account)
Users delete their account and data themselves — web account page or the app's Account tab,
effective immediately. Never write "email us to delete" anywhere: Apple 5.1.1(v) requires
in-app deletion, and that copy cost us a rejection on 2026-08-24.

### Store metadata compliance (added 2026-08-24 after a 2.3.6 rejection)
Auto-renewable subscriptions require the description to state each product's title, length
and price, plus functional Terms of Use and Privacy Policy links — the SUBSCRIPTION DETAILS
block above is mandatory, not decoration. App Store Connect's **App Information → License
Agreement (EULA)** and the version's Support/Marketing URL fields must be filled too.
Never write "managed on our website" in store copy: with IAP live it is both false and reads
as steering (3.1.1).

### Designer changelog — what's new since the last pack
- **2026-08-24:** **In-app purchase live on iOS** (monthly + Weekend/Season passes) and
  **in-app account deletion** shipped; store description now carries the mandatory
  subscription disclosures.
- **2026-08-22:** Slip tiers rebalanced — **3x and 5x, up to two of each daily**; 10x/20x
  retired. Copy anywhere quoting "5, 10 and 20" is stale.
- **2026-07-31:** Slip notifications now push to phones (drops for members, results for
  everyone) alongside Telegram.
- **2026-07-30:** **3 free Pro passes on signup shipped** — biggest messaging change; put
  it on anything conversion-oriented.
- **2026-07-30:** iOS app submitted to the App Store (build 1.0.0, phone-only).
- **2026-07-18:** Pending slips became **members-only across all tiers**; the settled
  record stays public. Tagline in use: *"The next call is the mystery — the past calls
  are the proof."*
- **2026-07-17:** **The Banker** launched (two legs, each ≥72% model probability — never
  describe it as "72% win chance" and never as a sure thing).

---

## 4. App Store (iOS) listing — SEO-optimized

- **Name (30 chars):** `PitchOdds: Football Analytics`
- **Subtitle (30 chars):** `Honest Soccer Predictions & xG`
  (keeps the brand word "Honest" AND indexes "soccer" — the high-volume US/global term)
- **Keywords field (95/100 chars, single tokens, no spaces, no words repeated from
  Title/Subtitle — Apple combines all three fields):**
  `dixon,coles,epl,1x2,btts,over,under,live,scores,fixtures,results,match,league,stats,accumulator`
  Never add `tips` or `betting` here (ASO reviews keep suggesting it): both are banned words
  (§1), contradict the review notes ("we never sell tips"), and attract the tipster audience
  that churns when we refuse to be one.
- **Promotional text (170 chars):**
  `Calibrated football predictions from a transparent Dixon-Coles model — live scores, Daily
  Slips with a public record, xG statistics, and every miss published.`
- **Description:**

```
PitchOdds is a football analytics app built on a transparent statistical football prediction
model — not a tipster service. Every probability comes from a per-league Dixon-Coles model
sharpened with xG statistics (expected goals), and every prediction is scored publicly after
full time: hits and misses alike.

WHAT YOU GET
• Calibrated match probabilities for 12 competitions — Premier League (EPL), LaLiga, Serie A,
  Bundesliga, Ligue 1, Championship, Eredivisie, Primeira Liga, Brasileirão and more
• Three markets per match: 1X2 (match result), Over/Under 2.5 goals, Both Teams To Score (BTTS)
• Expected goals (xG) for every fixture and the most likely scorelines
• A written explanation of every prediction — the model's reasoning, in plain language
• A public track record: every prediction scored, with hit rates and calibration charts
• Live scores with the estimated minute while matches are in play
• Daily Slips: accumulators at 3 and 5 combined odds built from the model's most
  confident calls — every slip settled publicly, wins AND losses
• The Mix: build and share a random slip of fixtures with our calibrated read
• Follow your teams and get kickoff alerts (Pro)

FOOTBALL ANALYTICS, DONE HONESTLY
Most prediction apps promise "sure odds". We publish our misses instead. Our model is
benchmarked openly against naive baselines and the betting market itself — and the full
methodology (Dixon-Coles with xG blending) is documented on our site.

PRO MEMBERSHIP
Today's open Daily Slips, live win probabilities that re-adjust with the score while the match
is being played, the full scoreline board (top eight scores + probability heatmap), Model vs
Market (our numbers beside the de-vigged market consensus), bookmaker odds snapshots for
context, and personal kickoff alerts. Every new account includes 3 free Pro passes — each
unlocks everything above for 24 hours, no payment required.

SUBSCRIPTION DETAILS
• PitchOdds Pro — auto-renewing monthly subscription, NGN 20,000 per month
• Weekend Pass — one-time purchase, 3 days of Pro, NGN 5,000
• Season Pass — one-time purchase, the whole season, NGN 150,000
Payment is charged to your Apple ID at confirmation of purchase. The monthly subscription
renews automatically unless auto-renew is turned off at least 24 hours before the end of the
current period; your account is charged for renewal within 24 hours of the end of the current
period. You can manage or cancel your subscription in your device's Account Settings after
purchase. Prices are shown in the app in your local currency.
Terms of Use (EULA): https://pitchodds.app/terms
Privacy Policy: https://pitchodds.app/privacy

PitchOdds provides statistics and information for education and entertainment. It is not
betting advice, and we never sell tips. 18+.
```

## 5. Play Store (Android) listing — SEO-optimized

- **App name (30 chars):** `PitchOdds: Football Analytics`
- **Short description (79/80 chars):**
  `Football & soccer predictions: xG stats, live scores, 1X2 & public track record`
- **Full description** (Play indexes keyword frequency in the body — the iOS description above
  works, with this SEO-denser opening paragraph swapped in):

```
PitchOdds is a football analytics and football prediction app powered by a transparent
Dixon-Coles football prediction model with xG statistics (expected goals). Get calibrated
probabilities for the Premier League (EPL), LaLiga, Serie A, Bundesliga, Ligue 1 and more —
1X2 match predictions, Over/Under 2.5 goals, and Both Teams To Score (BTTS) — each with the
model's written reasoning and a public track record that includes every miss.
```
(then continue from "WHAT YOU GET" above, unchanged)

### Store metadata notes
- Category: **Sports** (both stores). Content rating: no gambling (real or simulated).
- Screenshots to prepare (order matters — the track record is the differentiator, show it
  by slide 3): ① fixtures list with probability bars ② match detail with xG + scorelines
  ③ Results/record with ✓/✗ — "we publish every miss" ④ Daily Slips with the public
  won/lost record ⑤ The Mix. Frame each with a one-line caption in Bricolage Grotesque
  on #070707 when we produce framed versions; raw captures shipped for v1.0.
- Never use "betting", "odds comparison", or bookmaker names in titles/subtitles — keep those
  words to the in-app Pro context only.
```
