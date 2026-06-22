# The Mix — Design Spec

**Date:** 2026-06-22
**Status:** Drafted for review.
**Owner:** web/ (Next.js App Router)

---

## 1. Goal

A shareable, no-login feature that gives a visitor a **random handful of upcoming fixtures with the
model's calibrated read**, and lets them post it to X / Facebook / WhatsApp. The shared link
unfurls as a designed image card. The feature is playful ("surprise me") but stays firmly inside
the honesty contract — it is **not** a tipster bet-slip.

**Decisions locked in brainstorming:**
- **Selection:** "Surprise me" — a random spread of upcoming fixtures (not "our top picks").
- **Per game:** all three markets (1X2 + Over/Under 2.5 + BTTS), with **totals flagged as
  lower-confidence** (they sit at base-rate parity — see the totals diagnostic).
- **Share:** deep-link + a dynamic Open-Graph image card.
- **Name:** **The Mix**; the action button reads **"Surprise me."**

## 2. Honesty guardrails (load-bearing — this is why the feature is shaped this way)

The product's value is calibrated probabilities + an honest record, never tips. So:
- **Random, not ranked.** The set is a random sample, explicitly framed as "a random read," not
  "the matches most worth backing." This is the single most important framing choice.
- **No betting language anywhere** — no "tips", "bets", "picks to back", "accumulator", "banker",
  odds, stakes, or returns. Copy is "what the numbers say" / "our calibrated read".
- **Totals visibly humbler than 1X2.** 1X2 is the headline on each card; O/U 2.5 and BTTS render
  smaller with a "lower-confidence" tag, consistent with the calibration page.
- **Disclaimer present** on the page and in the share caption: "Calibrated probabilities, not
  betting advice." A link to `/about` (the methodology) sits on the page.
- **No login, no tracking, no persistence** — consistent with the public-by-design decision; a Mix
  lives entirely in its URL.

## 3. User flow

```
/mix  (landing — "The Mix")
  ┌─────────────────────────────────────────────────────────┐
  │ THE MIX                                                   │
  │ A random handful of fixtures with our calibrated read —   │
  │ not tips, not betting advice.  [How it works →]           │
  │                                                           │
  │ Size:  ( 5 ) ( 10 ) ( 15 ) ( 20 )      [ ⤮ Surprise me ]  │
  │                                                           │
  │ ┌───────────────┐ ┌───────────────┐ ┌───────────────┐    │
  │ │ Sat 27 Jun     │ │ ...           │ │ ...           │    │
  │ │ Spain vs Italy │ │               │ │               │    │
  │ │ [▓▓▓▓░░░] 1X2  │ │               │ │               │    │
  │ │ Spain 54%      │ │               │ │               │    │
  │ │ O2.5 51% · BTTS│ │               │ │               │    │
  │ │ 58%  ·low-conf │ │               │ │               │    │
  │ └───────────────┘ └───────────────┘ └───────────────┘    │
  │                                                           │
  │ Share this Mix:  [X] [Facebook] [WhatsApp] [Copy] [Share] │
  └─────────────────────────────────────────────────────────┘
```

1. Land on `/mix` → a random set of 5 is shown immediately.
2. Tap a size (5/10/15/20) or **Surprise me** → reshuffles client-side from the upcoming-fixtures
   pool already loaded (instant, no network).
3. **Share** snapshots the current set into a stable URL `/mix/<ids>` and opens the chosen target.
4. A recipient opening `/mix/<ids>` sees **exactly that set** (deterministic), with a "Make your
   own Mix" link back to `/mix`.

## 4. Architecture

Three routes plus small components. Everything reads Supabase (anon, read-only) and reuses existing
queries; no new tables, no writes.

```
web/app/mix/page.tsx                  Server: loads upcoming fixtures -> <MixBoard> (client).
web/components/MixBoard.tsx           Client: size state, client-side shuffle, renders cards + share.
web/components/MixCard.tsx            One fixture card (1X2 prominent, totals flagged).
web/components/ShareBar.tsx           Client: X / Facebook / WhatsApp / native share / copy link.
web/app/mix/[set]/page.tsx            Server: deterministic shared view from ids; generateMetadata.
web/app/mix/[set]/opengraph-image.tsx Dynamic OG image (next/og ImageResponse) for the set.
web/lib/queries.ts                    + getFixturesByIds(); factor a shared toFixtureVM() helper.
web/components/TopBar.tsx             + "The Mix" nav link.
```

### 4.1 Data
- `/mix` reuses **`getUpcomingFixtures()`** (already returns upcoming matches with their latest
  prediction) → maps to the existing `FixtureVM` shape. The full pool is sent to the client so
  shuffling is instant and offline-free.
- New **`getFixturesByIds(ids: number[])`**: fetch matches whose id ∈ ids (cap at 20) + each one's
  latest prediction + resolve team names; return `FixtureVM[]` **preserving the requested order**.
- Factor the `match+pred -> FixtureVM` mapping (currently inline in `app/page.tsx`) into a shared
  `toFixtureVM(match, pred, teams)` so the home page, `/mix`, and `/mix/[set]` agree.

### 4.2 The set id encoding
- `/mix/<set>` where `<set>` is a dash-joined list of football-data match ids, e.g.
  `/mix/538172-538180-538195`.
- Parse: split on `-`, keep valid positive integers, **cap at 20**, dedupe. Invalid/extra are
  dropped silently (defensive — the OG fetcher and the page both use the same parser).

### 4.3 Share targets (`ShareBar`)
Given `url` (absolute `/mix/<ids>`) and `caption`:
- **X:** `https://x.com/intent/post?text=<caption>&url=<url>`
- **Facebook:** `https://www.facebook.com/sharer/sharer.php?u=<url>`
- **WhatsApp:** `https://wa.me/?text=<caption + " " + url>`
- **Native:** `navigator.share({ title, text: caption, url })` when available (mobile); button
  hidden if unsupported.
- **Copy link:** `navigator.clipboard.writeText(url)` with a "Copied" confirmation.

Caption (no betting language): `"My PitchOdds Mix — calibrated probabilities for N matches (not betting advice)"`.

### 4.4 Open-Graph image (`app/mix/[set]/opengraph-image.tsx`)
- `next/og` `ImageResponse`, 1200×630, brand palette (hardcode the dark tokens: bg `#0f0f0e`,
  ink `#f4f4ef`, lime `#c6f135`, away `#ff5a4d`) since Tailwind/CSS-vars don't apply inside OG.
- Load the **Bricolage Grotesque** display font for the OG render (fetch the woff at build/run and
  pass to `ImageResponse({ fonts })`).
- Content: header "PitchOdds · The Mix", up to **6** fixtures (home v away + 1X2 lean + favourite
  %), a "+N more" chip if the set is larger, footer "Calibrated probabilities · not betting advice".
  The OG card deliberately shows **1X2 only** (the totals don't fit legibly at this size and 1X2 is
  our strongest market); the full O/U + BTTS read lives on the page itself.
- `generateMetadata` on `/mix/[set]` sets the title/description; Next wires `og:image` to this route
  automatically.

## 5. Components — responsibilities

- **MixBoard (client):** props = full `FixtureVM[]` pool. State: `size` (5/10/15/20), `shown`
  (current shuffled subset, lazy `useState` initialiser — no setState-in-effect, per the React 19
  lint rule). `surprise()` = pick `size` random items (Fisher–Yates over a copy). `shareUrl()` =
  build `/mix/<ids>` from `shown`. Renders the responsive card grid + `<ShareBar>`.
- **MixCard:** one `FixtureVM`. Reuses `ProbBar` for 1X2; shows favourite name + %, then a muted row
  `O2.5 {pct} · BTTS {pct}` with a small "lower-confidence" tag. Links to `/match/{id}`.
- **ShareBar (client):** pure presentational + the handlers in §4.3. No app state.
- **/mix/[set] page (server):** parse ids → `getFixturesByIds` → render the same `MixCard` grid
  (read-only, no shuffle) + `ShareBar` + a "🎲 Make your own Mix" CTA to `/mix`. Honesty note + the
  `/about` link. `revalidate = 1800`.

## 6. Edge cases
- **Fewer upcoming fixtures than the chosen size:** use all available; if the pool is tiny, the size
  buttons above the pool size are disabled.
- **Empty pool** (no upcoming fixtures with predictions): friendly empty state, reuse the fixtures
  page's wording.
- **Shared set with finished/missing matches:** `getFixturesByIds` returns only matches that still
  exist and have a prediction; finished ones are included but shown with their pre-match read (v1
  does not show results — see §9). If **none** resolve, the shared page shows "This Mix has kicked
  off — make a new one" with the CTA.
- **Malformed `<set>`:** the shared parser drops junk; if nothing valid remains → the same empty
  state. The OG route renders a generic "The Mix" card rather than erroring.
- **Abuse / huge ids list:** hard cap 20 ids everywhere.

## 7. Testing & acceptance criteria
1. `/mix` renders a random set of 5 on load; size buttons change the count; **Surprise me**
   reshuffles without a network call.
2. **Share builds `/mix/<ids>` from the current set**, and opening that URL renders **exactly**
   those fixtures in order (deterministic) — verified by building a set and reloading its link.
3. Each X / Facebook / WhatsApp URL is well-formed (encoded caption + url); copy writes the absolute
   URL; native share button only appears when `navigator.share` exists.
4. The OG image route returns a 1200×630 PNG for a valid set and a generic card for an empty/invalid
   one (verified by fetching the route in a build).
5. **Honesty checks:** totals carry the lower-confidence tag; no betting-language strings anywhere in
   the feature; the disclaimer + `/about` link are present on both `/mix` and `/mix/[set]`.
6. Responsive (cards reflow, share bar wraps) and keyboard-accessible (the global focus ring
   applies); `npm run lint`, `tsc --noEmit`, and `npm run build` pass.

## 8. Out of scope (YAGNI)
- Accounts, saved mixes, or any server persistence (a Mix lives in its URL).
- Analytics / share-count tracking.
- Socials beyond the four targets + copy.
- Editing a shared set on the `/mix/[set]` page (you make a new one on `/mix`).

## 9. Possible follow-ups (not now)
- **Results in shared sets:** for a Mix whose matches have since finished, show the actual score and
  a ✓/✕ vs our lean — a natural tie-in to the live track record and a strong honesty signal.
- A "Mix of the day" deterministic-by-date set for a recurring shareable.
