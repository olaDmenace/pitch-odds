# Mobile app — Option B: fully native (locked 2026-07-14)

Owner decisions: (1) fully native UX, no webview content; (2) Netflix model — NO purchase
in-app, no purchase links; sign-in + Pro perks work, buying happens on the website;
(3) push = BOTH followed-team kickoff alerts AND daily digest ping; (4) rich animated
splash + first-run feature onboarding.

## Architecture
- Expo Router + TypeScript, Reanimated for all motion, brand tokens mirrored from the site
  (#070707 page, #c6f135 lime, #4f86ff blue, #ff5a4d red, Bricolage-like display type).
- Data: public /api/v1 for fixtures/matches; Supabase JS (anon) for the rest; Supabase Auth
  (same magic-link) with expo-secure-store session storage. RLS unchanged.
- The app NEVER calls football-data/odds providers directly — reads our API/DB only,
  same boundary as the website.

## Phases
1. **Foundation + wow** (first build): animated splash (three brand bars rise + settle,
   logo fade-through — pure Reanimated, no external assets), onboarding carousel
   (4 slides: calibrated probabilities / honest track record / market context / alerts),
   bottom tabs (Fixtures · Mix · Results · Account).
2. **Fixtures native**: 60fps list, league chip filter row, skeletons, haptics, pull-to-refresh.
3. **Match detail native**: animated probability bars, markets, reasoning, odds, Pro
   Model-vs-Market.
4. **Account + auth**: magic-link sign-in, Pro status display (no purchase; if not Pro, copy
   says "Manage membership on the website" with NO link on iOS builds).
5. **Follows + push**: server-side team follows (new `team_follows` table + web parity later),
   expo-notifications tokens in `push_tokens`, pipeline step sends kickoff alerts + daily digest.
6. **Store prep**: EAS production builds, review positioning (sports statistics/information;
   no wagering; content rating: no gambling).

## Store-compliance guardrails
- No Go Pro button, no external purchase links in app builds (Apple 3.1.1 / Play billing).
- Privacy policy: /privacy (live). Account deletion contact in-app (Apple requirement).
