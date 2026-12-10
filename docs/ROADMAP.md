# PitchOdds — Feature Roadmap & Decision Log

A living backlog of vetted ideas: what we're building next, what we're watching before
deciding, and — just as important — what we've **permanently rejected and why**, so ideas
that failed on evidence don't get relitigated every time they reappear in a new coat.

Everything here is subordinate to the honesty contract in `PRD.md`: shown reasoning, a public
track record that includes every miss, and never tips. A feature that can't survive those
constraints doesn't get built, however lucrative it looks.

_Last updated: 2026-08-27._

---

## 0. Now — what's in flight (2026-08-27)

**Blocked on Apple.** iOS **1.0.0 (5)** submitted 2026-08-27 after three rejections
(3.1.1 twice, then 2.1(b)/2.3.6/5.1.1(v)). Everything they asked for is done — see
`STORE.md` "Review history" for what each rejection actually meant and the standing rules
that came out of it. Nothing else ships to the App Store until there's a verdict.

**Owner's queue** (none of it blocks Claude):
- **Anthropic top-up (~$5)** — restores automated reasoning and turns the GitHub alarms
  green; until then Claude hand-writes explanations for near-kickoff slates only.
- **Monday metrics ritual** — admin → Audience now has real data (`ANALYTICS.md`).
- **Google Play developer account ($25)** — the moment iOS lands.

**Claude's queue, in order:**
1. **GTM Phase 1** (on the owner's word): shareable receipt cards, Beat-the-Model, 2–3
   academy articles. Overdue — August went to firefighting.
2. **Android build** once the Play account exists. RevenueCat already handles Play billing;
   the app is cross-platform already. Biggest audience lever we have (Nigeria is
   Android-first).
3. **Model work: nothing until matchday 5** — the queue and the tripwire live in
   `MODEL-CHANGELOG.md`.

**Watching:** the RPS tripwire (>0.21 after matchday 5 → investigate); the Banker's cadence
under the new 3x/5x tiers; the first Pro conversions; audience splits accruing since
2026-07-31.

---

## 1. Adopted — build next (priority order)

### 1.1 "Beat the Model" prediction contest
Users make their own 1X2 calls before kickoff; the model makes its own; both get scored with
the same public metrics (hit rate, and RPS for the brave). Weekly/monthly leaderboards.
- **Why:** pure engagement with zero tipster risk. It *teaches* users how hard prediction is —
  which is the brand. Creates daily return visits and a community scoreboard.
- **Sketch:** `user_picks` table (profile_id, match_id, pick, created_at, locked at kickoff);
  scored by the existing hourly scoring job; leaderboard page + tab. Guests can play locally;
  the leaderboard requires an account (signup driver).
- **Cost:** no new APIs. Moderate build.

### 1.2 Weekly email digest ("Your week on PitchOdds")
Personalized weekly email: followed teams' upcoming fixtures with our read, the week's track
record (hits AND misses), slip results, streaks.
- **Why:** retention lever; the email system (provider-agnostic SMTP) is already built and
  activates the moment Mailrelay credentials land.
- **Blocked on:** SMTP setup (owner action — see HANDOVER/checklists).
- **Cost:** none beyond the existing free email tier.

### 1.3 Betting journal + discipline insights (future Pro pillar)
Members log their bets (manually at first); we compute ROI, win rate, stake patterns, and
behavioural flags: "you increase stakes after losses", "your accuracy drops after your third
bet of the day".
- **Why:** the single most differentiating idea from external reviews. Nobody else in this
  market does honest self-tracking; it is pro-user, defensible, and deepens the "discipline,
  not tips" identity. Pairs naturally with the public track record.
- **Guardrails:** we analyse the user's own behaviour; we never suggest bets. Responsible-
  gambling framing throughout; this feature must make people bet *less* badly, not more.
- **Cost:** no new APIs. Significant build — phase after launch traction.

### 1.3b The Banker + slips access flip — shipped 2026-07-17

The answer to "why pay for a slip that loses most days?" — not by lying about
probabilities, but by adding the tier whose honest win chance sits ABOVE a coin flip.
**The Banker** (target_odds=2): exactly two legs at ≥72% model probability each, short
odds, lands most days; skipped (never diluted) when the slate lacks two legs that strong.
Access model flipped with it: the 5/10/20/best-available slips became **free** (daily
habit, top of funnel; also dropped in the public Telegram channel via `slips_free`), the
pending Banker is **Pro-only** (RLS, migration 0026), and every settled slip of every
tier stays public — the Banker's own record is the ad. Frequency wording ("lands about
4 days a week") joins percentages on every slip card, web and mobile.

### 1.3c Three free Pro passes on signup — shipped 2026-07-30

Every account gets 3 one-tap passes; each unlocks the full Pro desk (pending slips, The
Banker, live probabilities, full scoreline board, kickoff-alert perk) for 24 hours. No
card, no stacking (one pass runs at a time), server-side redemption only (SECURITY
DEFINER function; profiles columns have no user write path).
- **Why:** the tester objection was "why pay when Telegram is free?" — the strongest
  answer is a taste of the real thing on a real matchday. Converts accrued trust into
  trial without discounting the price. Sourced from the external validation review
  (PROJECT_VALIDATION.md) — the one proposal from it we adopted.
- **Where:** migration 0032; /slips teaser + /account (web); Slips + Account tabs
  (mobile); signed-out teaser now says "Sign up free — get 3 Pro passes".

### 1.3d Slip tiers rebalanced — shipped 2026-08-22

10x and 20x slips retired; a 3x tier added; up to **two slips per tier per day** on deep
slates (disjoint matches, identical thresholds — the second is honestly weaker or it
isn't built). The Banker stays singular by design ("the" two strongest legs).
- **Why:** the record read as "21% accurate" when it was landing exactly its own printed
  probabilities (avg 30%) — the lottery tiers (all lost, on script) dragged perception.
  Land-rate is set by odds, not cleverness: ~50% (2x) / ~33% (3x) / ~20% (5x). Shorter
  tiers make the record visibly land ~2 days in 3 without touching calibration.
- **Not done:** no value-bet leg selection to "beat" those rates (standing rejection).
  Settled 10x/20x slips stay on the public record untouched (migration 0035).

### 1.3e Call of the Day + tier tightening — shipped 2026-09-07

Owner decision: *"we shouldn't design to lose most days — optimise for people winning."*
Land rate is set by the odds (a 3x accumulator lands ~1 in 3 as arithmetic), so the only
honest lever is a **shorter ticket**. Added the **Call of the Day** (`target_odds = 1`):
one leg, the model's strongest call, >= 70% model probability or it isn't published.
- **Evidence** (`scripts/backtest_call_of_the_day.py`, 31 slate-days): offered on 19 days,
  settled 18, **landed 13 — 72%** (claimed 81%). The Banker 60% (claimed 66%), 3x 29%
  (claimed 35%), 5x 12% (claimed 26%).
- **Nothing was retired.** The 5x stays exactly as it is — owner call: "people might need
  them, let people decide." Tiers are ordered by how often they land, with the trade stated
  ("short slips win often and pay little") rather than made for the reader.
- **Tier tightening** shipped alongside: the closing leg now lands nearest the target
  instead of blowing past it. Replay over 21 days: mean overshoot 1.37x -> 1.08x, worst
  2.27x -> 1.48x, duplicate tier-pairs 2 -> 0.
- **Watch:** every tier landed BELOW its own claim (72/81, 60/66, 29/35, 12/26). Small
  samples, but the direction is consistent — evidence for monthly Platt recalibration
  (improvement queue, `MODEL-CHANGELOG.md`).

### 1.3f Void legs: a match that is not played drops out — shipped 2026-12-07

Owner decision after a 5x ticket (2026-12-06) sat pending with three legs won and its fourth
match, ADO Den Haag v Excelsior, postponed. Nothing settled a leg whose match was not played,
so the slip would have stayed pending for ever, and a pending slip is members-only, so it
would never have reached the public record either.

- **Rule (the ordinary bookmaker one):** a leg whose match is not played is **void**. The
  slip settles on the legs that were played, at the product of their odds. A lost leg still
  loses the slip. A slip with no leg played is `void` and counts as neither a win nor a loss.
- **When a leg is void** (each is something the data feed states, never a guess):
  the match is postponed, cancelled or awarded; or it was moved to a kickoff more than 24
  hours after the one the leg was published with; or it was suspended and has no result 24
  hours after that kickoff. A match that only looks unplayed because our own data is stale
  stays pending.
- **A void leg stays void.** If the match is replayed weeks later it is a different bet at a
  different price, and the leg is not reopened.
- **What changes on the record:** the void leg stays on the slip, labelled Void. The slip's
  combined odds and model probability are restated over the legs that were played (the
  ticket above: 5.09 -> 3.30, a win). The published figures stay recoverable, because every
  leg keeps its own odds. A slip that had already lost keeps its verdict; only the leg
  detail is filled in.
- **Tier:** the slip stays in the tier it was published in. A 5x that settles at 3.30 is
  still a 5x ticket in the record, at the return it really paid.
- **Rejected:** waiting for the replay. It can be weeks away, and by then the price and our
  probability no longer describe the bet.
- **Where:** `slips.py` (`leg_is_void`, `settle_slip`, `resettle_patch`) and its port in
  `supabase/functions/live-tick/postmatch.ts`; the live tick now writes a called-off status
  into `matches`; labels on web `/slips`, the app's Slips tab and the Telegram receipt.


### 1.3g Overshoot cap: a slip far over its target loses the tier label — shipped 2026-12-08
Owner decision, 2026-12-08. On a thin slate the builder cannot land near the target: on
2026-12-07 (four fixtures) the "3x" closed at 4.28 and the "5x" at 7.48. A slip that far over
lands like the longer slip it really is, so the badge misdescribes it and the record reads as
failure. Rule: a 3x or 5x slip that closes more than 25% over its target (above 3.75 / 6.25)
is published as "Best of the day" (`target_odds = 0`) with the same legs and its real odds,
at most two a day. Picks and settlement are unchanged; only the label is. On such days there
may be no slip labelled 3x or 5x. Code: `slips.OVERSHOOT_CAP`, `split_overshoots`,
`build_slips.py`. No display change was needed: every surface already names tier 0.

### 1.3h Spread rule: a match in at most two of a day's slips — shipped 2026-12-09
Owner decision, 2026-12-09. Every tier started from the same strongest legs, so the day's top
match sat in most of that day's slips. On 2026-12-08 Bayern (85%, lost 3-5) was in four of six
and sank all four, including a 5x that won its other four legs. Rule: a match may appear in at
most two of a day's slips. Call of the Day and The Banker choose first, then the first 3x and
5x, then the second ones. A tier slip that cannot be built inside the limit is built without
it, so the day never loses a slip to the rule. Picks are still the model's most likely
outcomes from the same candidate pool; no threshold changed.

Evidence: a replay of the 37 past slip days whose predictions and odds are still stored
(approximate: it reproduces the slips actually published on 15 of them, because the building
rules changed several times before). Same number of slips (159 old, 160 new). Days with four
or more slips where every slip lost: 4 of 26 old, 1 of 26 new. Share of a day's slips holding
its most-used match: 74% old, 52% new. Slips won: 52 old, 54 new (3x 16/55 to 19/53, 5x 7/45
to 6/44), which is noise. More slips closed over the overshoot cap (13 to 17), because a
smaller pool has fewer closing legs. What it supports: the slips fail together less often.
What it does not: a higher hit rate. Never claim one.
Code: `slips.MAX_SLIPS_PER_MATCH`, `build_spread_tiers`, `count_matches`, `build_slips.py`.

Noted alongside, not acted on: legs the model rated 80%+ have landed 70% (23 of 33) on the
live record. Small sample; revisit at the blend review (4-6 January 2027).

### 1.3i What free users see of Pro: locked previews, the shortlist, the Mix limit — shipped 2026-12-10
Owner decision, 2026-12-09, at 40 accounts, 5 ever paid, 1 active. The free tier already
answered a bettor's question (every match's probabilities, the Call of the Day, a full-size
Mix), so Pro sold mostly packaging, and a visitor saw a blank "for members" wall with nothing
behind it. Four changes, none of which hides a probability or a settled result:

1. **Locked slip cards.** `public.slip_teasers()` (migration 0042) returns each pending slip's
   tier, leg count, combined odds, model probability and publish time, never its legs. A
   visitor without Pro sees one locked card per slip with those real numbers, and a receipt
   for the last settled day ("0 of 4 members' slips landed", or the winners and their odds,
   whichever is true). Nothing is blurred or invented.
2. **Top calls (`/top`, Pro).** The day's strongest calls across all leagues, one per match,
   ranked (`web/lib/shortlist.ts`, twin in `mobile/lib/shortlist.ts`). Without Pro the rows
   show rank, competition and probability; match and pick are left out of the HTML. The
   "Most confident" sort on the fixtures board is Pro for the same reason. This gate is
   interface-only: the inputs are the public predictions.
3. **The Mix.** Free is a set of 2 matches (`FREE_MIX_SIZE`); larger sets are Pro. A shared
   Mix link still opens for everyone.
5. **A reason to stay.** The weekly digest gives members "Your week on the desk": every slip
   of the last seven days with its result and the true count. Non-members get the count and
   a Go Pro link.

Not changed: match probabilities, the record, the free Call of the Day, and the three free
24-hour passes (owner: the pass is the full taste, on purpose). Rejected for now: putting
over/under and BTTS behind Pro. Measure Pro sign-ups before adding anything else.
Open question: the digest's "The week ahead" still lists five confident calls for everyone.

### 1.4 Copy-friendly slips (action-friction reducer)
One-tap "Copy slip" on Daily Slips and the Mix: clean text with legs, markets and odds, ready
to rebuild at any bookmaker. The honest ceiling of "help users act": we never touch the
transaction (see §3.4), we just make the ten minutes of thinking portable.
- **Cost:** trivial. Ships in an afternoon.

### 1.5 Betting academy (education content)
Short, plain-language articles: what probability means, why accumulator odds compound against
you, bankroll basics, the psychology of chasing losses, how to read our calibration page.
- **Why:** SEO surface (evergreen queries), trust-building, and it converts the honesty
  positioning into content. Cheap to produce incrementally.
- **Cost:** writing time only. Static pages under `/learn`.

---

## 2. Under monitoring — decision pending evidence

### 2.0 Ideas parked from the external validation review (2026-07-30)
From PROJECT_VALIDATION.md; adopted: free Pro passes (§1.3c). Parked pending evidence:
- **Telegram bot commands (`/banker`, `/predict`)** — a DB-read-only version is honest and
  cheap, but it's a retention nice-to-have; revisit when the members channel passes ~100.
  An LLM-on-demand version violates batch-not-live and stays out.
- **Pro VIP / Developer tier ($9.99, API keys + bot)** — premature before the base Pro
  tier has meaningful volume; API keys already sit in §4 as a Pro perk.

### 2.1 Exact-score prediction as a paid feature
The private admin monitor (`/admin` → Scoreline accuracy) tracks the model's #1 scoreline and
top-3 hit rates against the model's own expected hit rate, per competition.
- **Decision rule:** revisit once domestic leagues resume (Aug 2026) and the monitor holds a
  few hundred **club-league** matches. If club top-1 sits near the model's expected ~11–14%,
  productise as "the scoreline board with probabilities" (already Pro). If it stays materially
  below expectation, keep the board as-is and never headline "score predictions".
- **Current data (2026-07-16):** 70 matches, all World Cup (our flagged low-confidence
  regime): top-1 4.3% vs 14% expected; top-3 25.7%. Too early and wrong regime — no decision.

### 2.2 Live in-play odds movement
Needs a live-odds feed (odds-api.io higher tier, ~2–4× the current pre-match plan) and breaks
the batch architecture. Revisit when revenue clears the added cost with margin.

### 2.3 Team news / lineups / events (subs, cards)
Not in football-data's free tier. Candidate providers: API-Football (~$39/mo tier) or a
football-data paid plan. Revisit if the live match centre (shipped 2026-07) shows strong
engagement in analytics.

---

## 3. Standing rejections — decided on evidence, do not relitigate

### 3.1 Value bets / value scanner / "odds discrepancy alerts" / arbitrage
**Rejected four times** (financial review, feature brainstorms, external AI reviews).
- **The evidence:** our Phase-2 walk-forward evaluation shows the de-vigged market's
  probabilities score *better* than our model (RPS) in every competition measured (e.g. PL
  market 0.2060 vs model 0.2098). When we disagree with the market, the market is usually
  right. A "value bet" product sells the claim that our disagreements are profitable — our own
  scoreboard says they are not.
- **Also:** it would make us indistinguishable from tipster channels, jeopardise the stores'
  "no betting functionality" posture, and contradict every line of marketing we run.
- **What we do instead:** Model vs Market (Pro) shows the disagreement *as context*, labelled
  "the market is usually right when we disagree — context, never value signals."

### 3.2 Bookmaker affiliate revenue
Affiliates pay us when our users lose money betting. That incentive is visible to users and
poisons a trust brand — same reasoning as the standing "no ads" decision. Revenue stays
subscription-only, with the one exception in §3.2a.

### 3.2a Exception: labelled sponsored articles (owner decision, 2026-12-02)
Paid articles are accepted, on the website only. This is a deliberate narrowing of the "no
ads" decision, taken by the owner in response to an inbound enquiry (Tips.gg); the rest of
§3.2 stands. It is not affiliate revenue: the fee is flat and paid in advance, and nothing we
earn depends on what a reader does afterwards.
- **Where:** `/sponsored` and `/sponsored/<slug>` only. Never inside match pages, slips,
  the record, `/api/v1` or the mobile apps (store posture: statistics and information).
- **Disclosure:** every article names its sponsor and carries the "Sponsored" notice; every
  link is `rel="sponsored nofollow"`. An unmarked paid link breaks Google's spam policy and
  is not for sale at any price.
- **Content:** links go to the sponsor's own domain only. No bookmaker links, bonus, promo
  or booking codes, and none of the language in §3.3. We may edit for accuracy.
- **Enforced in code:** `web/lib/sponsored.ts` checks every rule above and fails the build
  on a breach. Change the rule there and here together.
- **Still rejected:** bookmaker affiliate links, display advertising, paid mentions inside
  existing pages, and any sponsor influence over predictions or the record.

### 3.3 Tipster language and framing
"Sure odds", "banker", "drops", "guaranteed", "tips" — never, anywhere, including paid
features. The Daily Slips exist precisely as the honest inversion of "5 odds daily": most
confident calls only, the whole-slip probability shown (including the probability it loses),
and every slip settled publicly.

### 3.4 Bet placement on behalf of users (bookmaker integration)
**Rejected 2026-07.** Three independent walls, any one of which is fatal:
- **Technical:** Nigerian bookmakers expose no public bet-placement APIs; the only paths are
  enterprise partnerships (granted only to licensed operators) or automating users' accounts
  with their credentials — a ToS-violating, ban-attracting, credential-custody security
  nightmare.
- **Regulatory:** transmitting a bet makes PitchOdds a gambling intermediary — state gaming
  licences (LSLGA et al.), KYC/AML, age verification — and reclassifies the apps as real-money
  gambling apps in both stores, voiding the "statistics & information" posture, content
  ratings and ad eligibility.
- **Strategic:** "never betting advice" cannot coexist with booking bets; the incentive flips
  to maximising betting volume and the trust moat dies.
**What we do instead:** own the thinking before the bet, not the transaction. Copy-friendly
slips (§1) reduce action friction with zero exposure; the bookmakers can fight over the booking.

**Also covered by this rejection (2026-07-30):** bookmaker **booking-code strings**
(pre-formatted SportyBet/Bet9ja codes on slips, proposed in PROJECT_VALIDATION.md §2.2).
Booking codes are bet-placement facilitation in store-review terms and sit one step from
the affiliate incentive (§3.2). The plain-text copy button is the honest ceiling.

### 3.5 In-app purchases / purchase links in the mobile apps
Netflix model. The apps sell nothing and link to nothing purchasable — membership is managed
on the website. Keeps Apple 3.1.1 / Play billing compliance trivial.

---

## 4. Smaller queued items (no decision needed, just scheduling)

- API keys as a Pro perk (programmatic access to the public API with higher limits).
- ~~Premium members' Telegram group~~ — shipped 2026-07-16: private channel, single-use
  10-minute invite links minted for active members from /account; slip drops post there,
  settled results post publicly. Future hardening: kick members whose subscription lapses
  (needs bot update-polling to map Telegram user ids to profiles).
- "Mark paid" button on the admin referral ledger.
- Fixtures/results provider migration to odds-api.io (drops the football-data dependency).
- AFCON coverage when fixtures appear in the data.
- Mobile: Team pages / follow management screen to match the web.
- ~~Head-to-head on match pages / web team pages~~ — turned out to already exist (match-page
  H2H + Form tabs; /team/[id] with per-team accuracy). Team pages gained a last-5 form strip
  2026-07-17.
- ~~Kickoff countdown~~ — shipped 2026-07-17 (match page, <48h to kickoff).
- ~~Top scorers~~ — shipped 2026-07-17: /scorers (all 12 competitions, off-season fallback to
  the finished season), daily refresh in the pipeline, table `top_scorers` (0025).

---

## 5. External review notes (for context)

Two external reviews (a financial review, 2026-07; a ChatGPT product review, 2026-07) both
independently confirmed the core positioning — transparency + public scoring is the
differentiator in a market of tipsters. Adopted ideas from them are in §1; their value-bet,
affiliate, and template-financial suggestions are addressed in §3. Their revenue forecasts
assumed funded-team economics; our actual break-even is ~17 Pro subscribers/month, which is
the number that matters.

### Competitor teardown: worldcup-polymarket-win (reviewed 2026-07-17)

github.com/yomislight/worldcup-polymarket-win — a World Cup site aggregating Polymarket
prices with an Elo-based model and LLM-generated "independent pricing". Notably deployed as
`pitchodds.sonic980828.workers.dev` (our brand name; created after pitchodds.app launched).

**Adopted from it** (real strengths, rebuilt on our data, queued in §4):
- **Head-to-head history on match detail** — computed from our own `matches` table (we hold
  multi-season history for model fitting), zero extra API cost.
- **Web team pages** (`/team/[id]`) — recent form badges, upcoming fixtures with our
  probabilities, our per-team scored accuracy. Static/SEO-friendly. Extends the queued
  mobile team-pages item.
- **Kickoff countdowns** on fixtures/match pages — small engagement win.
- **Top-scorers page per competition** — football-data.org `/scorers` is in our free tier;
  real data, good SEO surface.

**Monitored, not adopted:** prediction-market (Polymarket Gamma API, free/keyless) as an
additional public benchmark next to the de-vigged bookmaker line on the calibration page —
only if club-football coverage materialises; scrolling odds ticker — only if it can be done
without reading as a trading terminal.

**Rejected (already covered by §3):** their core is a value-bet scanner — "buy YES/NO" trade
recommendations on ±2% edges, LLM-invented probabilities (MiniMax prices matches directly),
hand-tuned Elo constants, fabricated player ratings, and an accuracy stat computed with
hindsight (their "recent form" factors use post-hoc data — the leakage our time-series rule
exists to prevent). Nothing in their model layer beats Dixon–Coles with walk-forward
evaluation.
