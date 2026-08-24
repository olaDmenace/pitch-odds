# PitchOdds — Go-To-Market Playbook

Written 2026-07-18. Owner: olaDmenace. Companion docs: `MARKETING.md` (copy + brand rules),
`ROADMAP.md` (feature ladder), `PRD.md` (positioning). Update after each weekly review.

---

## 1. Objective and north star

**North star: paying Pro members.** Break-even ≈ 17 monthly subscriptions. Everything in
this playbook exists to move one metric chain:

> reach → Telegram/app follower → registered account → *trust accrued over weeks of
> receipts* → Pro member → referrer

The unusual part of this GTM: **trust is the conversion event**, and trust compounds from
the public record. That means marketing here is mostly *distribution of receipts*, not
persuasion. We never claim wins we didn't log; the record does the talking.

## 2. ICP (who we're for)

**Primary:** Nigerian football fans, 18–35, who already stake small amounts weekly on
accumulators via SportyBet/Bet9ja, follow 2+ prediction Telegram channels, and have been
burned by "sure odds" merchants. Pain: they can't tell who to trust. Hook: *the only
channel that shows its losses.*

**Secondary:** data-literate football fans (global, English-speaking) who enjoy the
modelling itself — calibration pages, scoreline matrices. Small but loud; they share.

**Never target:** minors, problem-gambling signals, anyone via "get rich" framing —
see the banned-words list in `MARKETING.md` §1.

## 3. Positioning (one line per surface)

- **Tagline:** shown reasoning + an honest record — never betting advice.
- **Against tipsters:** "Every channel shows wins. We publish the losses too. That's the
  whole difference."
- **The Pro pitch:** "The next call is the mystery — the past calls are the proof, and
  the proof is free."
- **The Banker:** "Built to land most days. Audit its record before you pay a naira."

## 4. Asset map (what we already have — use before building anything new)

| Asset | GTM role |
|---|---|
| Public Telegram channel | Top of funnel; receipts + kickoff alerts + digest |
| Members Telegram channel | Retention; drops + no-slip notes + receipts |
| Settled-slip record (/slips) | The proof object; every promo links here |
| Weekly email digest | Retention + reactivation, already automated |
| Referral program (10% commission) | Built-in affiliate network; every member a marketer |
| Match/team/scorers pages | SEO long-tail engine (10x volume from August) |
| iOS TestFlight → App Store | Distribution + the only high-authority backlink a new site gets easily |
| Receipt OG images | Shareable proof cards (auto-generated) |
| 3 free Pro passes on signup (shipped 2026-07-30) | Activation hook: the answer to "why pay?" is a 24h taste of the full Pro desk — no card. Signup driver on /slips and the app; converts trust into trial without discounting the price |

## 5. Phased plan (timed to the season)

**Why timing matters:** the European season restarts mid-August — the single biggest
attention spike in the football calendar, and the moment our slate goes from ~1 match/day
to full 3x/5x slips + near-daily Banker. The heavy push lands THERE, not in the July lull.

### Phase 0 — Launch readiness (now → ~Jul 22)
- Finish store submission (screenshots, listing, review). Owner.
- Push-key + email templates (owner, ~10 min). Sweep findings fixed (Claude).
- Baseline metrics snapshot: GSC impressions, TG members, visits/day (admin → Traffic).

### Phase 1 — Quiet warm-up (~Jul 22 → Aug 8)
- **Cadence starts small:** 3 posts/week on X + WhatsApp Status: one receipt, one
  "how it works" honesty post, one fixture-day tease. Conduikt schedules these (see §7).
- Publish 2–3 academy articles (Claude writes; owner reviews): "Why 'sure odds' channels
  always die", "What calibration means", "Accumulator math nobody shows you". SEO needs
  the indexing lead time.
- Build **shareable receipt cards** + **Beat-the-Model** (Claude) so both are live before
  the opener.
- Seed 3–5 WhatsApp groups / Nigerian football Twitter with the *record page*, never the
  picks. Ask early testers to invite one person each (referral link).

### Phase 2 — Season-opener blitz (Aug 8 → Aug 31)
- **Daily rhythm, fully automated where possible:** morning members drop (auto) → midday
  public tease "members already have today's slips" (Conduikt-scheduled) → evening
  receipts (auto via Telegram; card image to X/WhatsApp).
- App Store launch announcement the week the PL returns.
- Beat-the-Model contest opens with a season-long leaderboard; every player's shared
  scorecard links back.
- Referral push: email + members-channel message: "10% of every subscription you bring,
  for as long as they stay."
- One micro-influencer experiment: 2–3 Nigerian football X accounts (10–50k followers),
  flat fee, mandated honest framing (they post our record link, not "sure odds").

### Phase 3 — Sustain & optimize (Sept →)
- Weekly retro against the metrics in §8; kill what didn't move installs/registrations.
- A/B the Pro pitch copy (Conduikt Growth tier has A/B if volume justifies $99/mo).
- Monthly "state of the record" post — the honesty flex, written from real numbers.

## 6. Channel playbooks (priority order)

1. **X/Twitter (build in public + receipts).** 1 acct: @PitchOdds. Content mix 40%
   receipts / 30% education / 20% product / 10% founder-voice. Every post ends at a link.
2. **WhatsApp (Nigeria's real network).** Status posts of receipt cards; share-to-WhatsApp
   buttons already on slips (copy button); groups seeded via testers, never spammed.
3. **Telegram growth loop.** Public channel link on every card/receipt; pinned post
   explains free vs members.
4. **App stores / ASO.** Keywords in `MARKETING.md`; ratings prompt post-launch (ask after
   a WON slip notification — happy moment).
5. **SEO.** Domain fix done; academy articles are the lever; scorers/team/match pages
   compound on their own from August.
6. **Referral.** The only paid channel we run day one — and we pay members, not platforms.

## 7. Tooling: Conduikt (conduikt.com) — adopted with guardrails

AI marketing automation aimed at solo founders: SEO audits, content generation, X/LinkedIn
scheduling, email sequences, campaign chaining. Pricing: Free (5 generations/mo, 1
project) / Pro $49/mo (250 gen, multi-channel publishing) / Growth $99/mo (adds campaigns
+ A/B).

**Where it fits us:**
- **X scheduling + repurposing** — its core value here: batch a week of receipt posts and
  teases in one sitting. This is the Phase 1–2 workhorse.
- **AI SEO audit** — run once against pitchodds.app; cheap second opinion on our SEO work.
- **Content drafts** — first drafts of academy articles and post variants.

**Where it does NOT fit (deliberately):**
- **Email** — our digest is built, branded, automated, and free; don't move it.
- **Unsupervised copy** — AI marketing copy defaults to hype. Every generated post must
  pass the `MARKETING.md` banned-words gate (*no "sure odds", "guaranteed", "tips",
  "winning picks"*). Configure its brand voice with those rules pasted in; still review
  every post until trust is earned.

**Adoption path:** start **Free** (5 generations tests the voice fit) → upgrade to
**Pro $49/mo only when Phase 2 begins** and the posting cadence actually demands it →
Growth only if A/B volume justifies it. Kill it in any month it doesn't demonstrably save
≥3 hours or move a §8 metric.

## 8. Metrics (weekly review, from the admin Traffic tab + GSC + store consoles)

| Metric | Source | Phase-2 target (Aug 31) |
|---|---|---|
| Visits/day | admin → Traffic | 200/day |
| Public TG members | Telegram | 500 |
| App installs | store consoles | 300 |
| Registered accounts | admin → Members | 150 |
| **Pro members** | admin → Members | **17 (all-in break-even)** |
| Referral-attributed subs | referral ledger | 20% of subs |
| Pass redemptions → Pro within 14 days | profiles.pro_passes vs subs | 10% of redeemers |

Break-even note: bare infrastructure (~$25/mo) clears at **2** subscriptions at ₦20,000;
the 17 figure is all-in — infra + Conduikt Pro + AI tooling + payment fees + buffer — and
stays the honest planning number.

Weekly ritual: 30 min, Monday (after digest ships): screenshot the numbers, one
keep/kill/double-down decision per channel. No vanity-metric debates.

## 9. Task split

**Owner:** store submission; X + WhatsApp presence (the human voice); community seeding;
influencer outreach; Conduikt account + review queue; weekly metrics ritual.

**Claude:** receipt cards; Beat-the-Model; academy article drafts; store listing copy
polish; referral email; any instrumentation the metrics need; monthly state-of-the-record
draft from live data.

---

*Rules that override this playbook: the banned-words list (`MARKETING.md`), the standing
rejections (`ROADMAP.md` §3), and the honesty contract (`PRD.md`). No growth tactic is
worth breaking the thing being marketed.*
