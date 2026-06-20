# Web Foundation + Browse (Fixtures & Match Detail) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the Next.js app's visual foundation (Kinetic design system, dark/light theme, fonts) and the two core read-only surfaces — the Fixtures index and the Match detail page — reading the existing `pitchodds` Supabase data.

**Architecture:** Next.js 16 App Router. Pages are async **Server Components** that read Supabase with the **anon key** (read-only RLS) via a typed client in `web/lib/`. Interactivity (theme toggle, match tabs) is isolated in small `'use client'` components. Colour/spacing come from CSS-variable tokens; charts are hand-built SVG; no component library.

**Tech Stack:** Next.js 16.2.9, React 19, TypeScript, Tailwind v4 (CSS-first), `@supabase/supabase-js`, `next/font/google` (Bricolage Grotesque + Space Grotesk).

**Scope note:** This is Plan 1 of 3. Follow-ups: Plan 2 = `/results` + `/calibration`; Plan 3 = tournament simulator backend + competition view. (The spec's tournament work is sequenced after the simulator data exists.)

**Reference:** `docs/superpowers/specs/2026-06-20-phase4-frontend-and-tournament-design.md`. Approved mockups in `.superpowers/brainstorm/` (gitignored): `match-kinetic.html`, `pages.html`.

**Conventions for every task:** run from `web/`. After each task: `npm run lint` and `npx tsc --noEmit` must pass, then commit. Never call football-data.org or the model from the web app — Supabase reads only.

---

## File structure (locked)

```
web/
  .env.local                      # NEXT_PUBLIC_SUPABASE_URL + ANON_KEY (gitignored)
  lib/
    supabase.ts                   # anon Supabase client factory (server-side reads)
    types.ts                      # DB row types
    queries.ts                    # cached data-access functions
    format.ts                     # tiny pure formatters (pct, outcome lean)
  app/
    globals.css                   # theme tokens + Tailwind @theme + base
    layout.tsx                    # fonts, <html data-theme>, TopBar, footer
    page.tsx                      # Fixtures index
    loading.tsx                   # fixtures loading skeleton
    match/[id]/page.tsx           # Match detail
  components/
    TopBar.tsx                    # server: wordmark + nav + ThemeToggle
    ThemeToggle.tsx               # 'use client': flips data-theme + cookie
    ProbBar.tsx                   # server: animated 1X2 bar
    FixtureCard.tsx               # server: one fixture row (links to match)
    MatchTabs.tsx                 # 'use client': H2H / Scorelines / Form / Model
    Heatmap.tsx                   # server: exact-score heatmap from score_matrix
```

---

### Task 1: Web env + Supabase client + DB types

**Files:**
- Create: `web/.env.local`
- Create: `web/lib/supabase.ts`
- Create: `web/lib/types.ts`
- Modify: `web/package.json` (add dependency)

- [ ] **Step 1: Install the Supabase client**

Run (from `web/`): `npm install @supabase/supabase-js`
Expected: adds `@supabase/supabase-js` to `dependencies`, exit 0.

- [ ] **Step 2: Create `web/.env.local`** with the public values (already in the repo `.env`; copy them):

```
NEXT_PUBLIC_SUPABASE_URL=https://cakudffxumjeqfefhtme.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNha3VkZmZ4dW1qZXFmZWZodG1lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE5MzgxMDEsImV4cCI6MjA5NzUxNDEwMX0.LGZ03zrMLYRKqp2h_e45ki_xWuc7tT3Q8uqV4JwzHgM
```

(`.env*` is already gitignored at the repo root.)

- [ ] **Step 3: Create `web/lib/supabase.ts`**

```ts
import { createClient } from '@supabase/supabase-js'

// Read-only client using the public anon key under RLS. Safe in Server Components.
// The web app never writes and never touches football-data.org or the model.
export function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / ANON_KEY')
  return createClient(url, key, { auth: { persistSession: false } })
}
```

- [ ] **Step 4: Create `web/lib/types.ts`** (mirror the DDL in `supabase/migrations/0001_init_schema.sql`):

```ts
export type Competition = {
  id: number
  code: string
  name: string
  area: string | null
  current_season_start_year: number | null
}

export type Team = {
  id: number
  name: string
  short_name: string | null
  tla: string | null
  crest_url: string | null
}

export type Match = {
  id: number
  competition_id: number
  season_year: number
  utc_date: string
  status: string
  matchday: number | null
  home_team_id: number | null
  away_team_id: number | null
  home_goals: number | null
  away_goals: number | null
  winner: string | null
}

export type TopScore = { home: number; away: number; prob: number }

export type Prediction = {
  id: number
  match_id: number
  model_run_id: number
  created_at: string
  lambda_home: number
  lambda_away: number
  p_home: number
  p_draw: number
  p_away: number
  p_over_25: number
  p_under_25: number
  p_btts_yes: number
  p_btts_no: number
  score_matrix: number[][] | null
  top_scores: TopScore[] | null
  reasoning: string | null
}
```

- [ ] **Step 5: Verify + commit**

Run: `npx tsc --noEmit`
Expected: no errors.

```bash
git add web/lib/supabase.ts web/lib/types.ts web/package.json web/package-lock.json
git commit -m "web: supabase anon client + DB row types"
```

---

### Task 2: Theme tokens, fonts, root layout, top bar, theme toggle

**Files:**
- Modify: `web/app/globals.css` (replace scaffold)
- Modify: `web/app/layout.tsx` (replace scaffold)
- Create: `web/components/TopBar.tsx`
- Create: `web/components/ThemeToggle.tsx`

- [ ] **Step 1: Replace `web/app/globals.css`** with the Kinetic tokens (dark default + light) and Tailwind v4 wiring:

```css
@import "tailwindcss";

:root[data-theme="dark"] {
  --page:#070707; --bg:#0f0f0e; --surface:#1b1b19; --bd:#2a2a27;
  --ink:#f4f4ef; --mut:#9a9a93; --home:#c6f135; --draw:#4f86ff; --away:#ff5a4d;
  --away-ink:#ff7468; --on-home:#0f0f0e;
}
:root[data-theme="light"] {
  --page:#eceae1; --bg:#faf9f4; --surface:#fffffe; --bd:#e0ddd0;
  --ink:#16160f; --mut:#6f6c62; --home:#b6e418; --draw:#2f6fed; --away:#e23b2e;
  --away-ink:#cf3023; --on-home:#15180a;
}

@theme inline {
  --color-page: var(--page);
  --color-bg: var(--bg);
  --color-surface: var(--surface);
  --color-bd: var(--bd);
  --color-ink: var(--ink);
  --color-mut: var(--mut);
  --color-home: var(--home);
  --color-draw: var(--draw);
  --color-away: var(--away);
  --font-display: var(--font-bricolage);
  --font-sans: var(--font-space-grotesk);
}

@keyframes grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; }
}

html { background: var(--page); color: var(--ink); }
body { font-family: var(--font-sans), system-ui, sans-serif; }
a { color: inherit; text-decoration: none; }
```

- [ ] **Step 2: Create `web/components/ThemeToggle.tsx`** (the only stateful piece; persists to a cookie so SSR matches):

```tsx
'use client'

import { useState } from 'react'

export default function ThemeToggle({ initial }: { initial: 'dark' | 'light' }) {
  const [theme, setTheme] = useState<'dark' | 'light'>(initial)
  function flip() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    document.documentElement.dataset.theme = next
    document.cookie = `theme=${next};path=/;max-age=31536000;samesite=lax`
  }
  return (
    <button
      onClick={flip}
      aria-label="Toggle colour theme"
      className="flex items-center gap-2 rounded-full border border-bd bg-surface px-3.5 py-1.5 text-[13px]"
    >
      <span>{theme === 'dark' ? '☾' : '☀'}</span>
      <span>{theme === 'dark' ? 'Dark' : 'Light'}</span>
    </button>
  )
}
```

- [ ] **Step 3: Create `web/components/TopBar.tsx`** (server component; reads the theme cookie to seed the toggle):

```tsx
import Link from 'next/link'
import { cookies } from 'next/headers'
import ThemeToggle from './ThemeToggle'

export default async function TopBar() {
  const theme = (await cookies()).get('theme')?.value === 'light' ? 'light' : 'dark'
  return (
    <div className="sticky top-0 z-10 border-b border-bd bg-page/85 backdrop-blur">
      <div className="mx-auto flex h-[60px] max-w-3xl items-center justify-between px-4">
        <Link href="/" className="font-display text-[22px] font-extrabold tracking-tight">
          Pitch<span className="text-home">Odds</span>
        </Link>
        <nav className="flex gap-5 text-sm font-semibold">
          <Link href="/" className="text-ink">Fixtures</Link>
          <Link href="/results" className="text-mut">Results</Link>
          <Link href="/calibration" className="text-mut">Calibration</Link>
        </nav>
        <ThemeToggle initial={theme} />
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Replace `web/app/layout.tsx`** — load fonts, seed `data-theme` from the cookie (no flash), mount the top bar + footer:

```tsx
import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { Bricolage_Grotesque, Space_Grotesk } from 'next/font/google'
import TopBar from '@/components/TopBar'
import './globals.css'

const bricolage = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-bricolage' })
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-space-grotesk' })

export const metadata: Metadata = {
  title: 'PitchOdds — calibrated football predictions',
  description: 'Pre-match probabilities with shown reasoning and an honest track record.',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get('theme')?.value === 'light' ? 'light' : 'dark'
  return (
    <html lang="en" data-theme={theme} className={`${bricolage.variable} ${spaceGrotesk.variable}`}>
      <body>
        <TopBar />
        <main>{children}</main>
        <footer className="mx-auto max-w-3xl px-4 py-12 text-center text-[13px] text-mut">
          PitchOdds · shown reasoning + an honest record · not betting advice
        </footer>
      </body>
    </html>
  )
}
```

- [ ] **Step 5: Verify + commit**

Run: `npm run dev` then open `http://localhost:3000`. Expected: top bar renders, theme toggle flips dark↔light and persists on reload (cookie). `npm run lint` and `npx tsc --noEmit` pass.

```bash
git add web/app/globals.css web/app/layout.tsx web/components/TopBar.tsx web/components/ThemeToggle.tsx
git commit -m "web: Kinetic theme tokens, fonts, layout, top bar + theme toggle"
```

---

### Task 3: Formatters + queries + the 1X2 ProbBar

**Files:**
- Create: `web/lib/format.ts`
- Create: `web/lib/queries.ts`
- Create: `web/components/ProbBar.tsx`

- [ ] **Step 1: Create `web/lib/format.ts`** (pure helpers):

```ts
export const pct = (p: number) => `${Math.round(p * 100)}%`

export type Lean = { side: 'home' | 'draw' | 'away'; p: number }

export function lean1x2(p_home: number, p_draw: number, p_away: number): Lean {
  const arr: Lean[] = [
    { side: 'home', p: p_home },
    { side: 'draw', p: p_draw },
    { side: 'away', p: p_away },
  ]
  return arr.reduce((a, b) => (b.p > a.p ? b : a))
}
```

- [ ] **Step 2: Create `web/lib/queries.ts`** — cached reads. Latest prediction per match is found by ordering `predictions.created_at` desc and keeping the first seen per `match_id`.

```ts
import { cache } from 'react'
import { supabase } from './supabase'
import type { Competition, Match, Prediction, Team } from './types'

export const getCompetitions = cache(async (): Promise<Map<number, Competition>> => {
  const { data } = await supabase().from('competitions').select('*')
  return new Map((data ?? []).map((c) => [c.id, c as Competition]))
})

export const getTeams = cache(async (): Promise<Map<number, Team>> => {
  const { data } = await supabase().from('teams').select('*')
  return new Map((data ?? []).map((t) => [t.id, t as Team]))
})

export type FixtureRow = { match: Match; pred: Prediction }

// Upcoming matches that have a prediction, newest prediction per match.
export const getUpcomingFixtures = cache(async (): Promise<FixtureRow[]> => {
  const db = supabase()
  const { data: matches } = await db
    .from('matches')
    .select('*')
    .in('status', ['SCHEDULED', 'TIMED'])
    .order('utc_date', { ascending: true })
    .limit(500)
  const ids = (matches ?? []).map((m) => m.id)
  if (ids.length === 0) return []
  const { data: preds } = await db
    .from('predictions')
    .select('*')
    .in('match_id', ids)
    .order('created_at', { ascending: false })
  const latest = new Map<number, Prediction>()
  for (const p of preds ?? []) if (!latest.has(p.match_id)) latest.set(p.match_id, p as Prediction)
  return (matches ?? [])
    .filter((m) => latest.has(m.id))
    .map((m) => ({ match: m as Match, pred: latest.get(m.id)! }))
})

export const getMatchWithPrediction = cache(
  async (id: number): Promise<FixtureRow | null> => {
    const db = supabase()
    const { data: match } = await db.from('matches').select('*').eq('id', id).single()
    if (!match) return null
    const { data: preds } = await db
      .from('predictions')
      .select('*')
      .eq('match_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
    if (!preds || preds.length === 0) return null
    return { match: match as Match, pred: preds[0] as Prediction }
  }
)
```

- [ ] **Step 3: Verify the queries return live data** (sanity before building UI):

Run (from `web/`): create a throwaway check —
`node --env-file=.env.local -e "import('./lib/queries.ts')"` is not valid for TS; instead verify via the page in Task 4. Mark this step done by confirming the Supabase REST URL is reachable: `curl -s "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/competitions?select=id&limit=1" -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY"` returns a JSON array (run with the values from `.env.local`).
Expected: `[{"id":...}]`.

- [ ] **Step 4: Create `web/components/ProbBar.tsx`** (server; animated via CSS `grow`):

```tsx
import { pct } from '@/lib/format'

export default function ProbBar({
  home, draw, away, size = 'lg',
}: { home: number; draw: number; away: number; size?: 'lg' | 'sm' }) {
  const h = size === 'lg' ? 'h-12 rounded-xl' : 'h-2 rounded'
  const seg = (w: number, color: string, label: string, val: number, on: string) => (
    <div
      style={{ width: `${w * 100}%`, background: `var(${color})`, transformOrigin: 'left',
               animation: 'grow 1s cubic-bezier(.16,1,.3,1) both' }}
      className={size === 'lg' ? 'flex flex-col justify-center pl-4' : ''}
    >
      {size === 'lg' && (
        <>
          <b className="font-display text-[22px] font-extrabold leading-none" style={{ color: `var(${on})` }}>{pct(val)}</b>
          <small className="text-[11px] uppercase tracking-wider" style={{ color: `var(${on})`, opacity: 0.85 }}>{label}</small>
        </>
      )}
    </div>
  )
  return (
    <div className={`flex overflow-hidden ${h}`} style={{ background: 'var(--surface)' }}>
      {seg(home, '--home', 'Home win', home, '--on-home')}
      {seg(draw, '--draw', 'Draw', draw, '--ink')}
      {seg(away, '--away', 'Away win', away, '--ink')}
    </div>
  )
}
```

- [ ] **Step 5: Verify + commit**

Run: `npx tsc --noEmit` and `npm run lint`. Expected: pass.

```bash
git add web/lib/format.ts web/lib/queries.ts web/components/ProbBar.tsx
git commit -m "web: cached Supabase queries, formatters, 1X2 ProbBar"
```

---

### Task 4: Fixtures index page

**Files:**
- Create: `web/components/FixtureCard.tsx`
- Modify: `web/app/page.tsx` (replace scaffold)
- Create: `web/app/loading.tsx`

- [ ] **Step 1: Create `web/components/FixtureCard.tsx`** (server; one row, links to the match):

```tsx
import Link from 'next/link'
import type { FixtureRow } from '@/lib/queries'
import type { Team } from '@/lib/types'
import { lean1x2, pct } from '@/lib/format'
import ProbBar from './ProbBar'

const nameOf = (t: Team | undefined, id: number | null) => t?.short_name ?? t?.name ?? `#${id}`

export default function FixtureCard({ row, teams }: { row: FixtureRow; teams: Map<number, Team> }) {
  const { match: m, pred: p } = row
  const home = teams.get(m.home_team_id ?? -1)
  const away = teams.get(m.away_team_id ?? -1)
  const lean = lean1x2(p.p_home, p.p_draw, p.p_away)
  const leanName = lean.side === 'home' ? nameOf(home, m.home_team_id)
    : lean.side === 'away' ? nameOf(away, m.away_team_id) : 'Draw'
  const time = new Date(m.utc_date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return (
    <Link
      href={`/match/${m.id}`}
      className="mb-2.5 grid grid-cols-[1fr_150px_96px] items-center gap-4 rounded-2xl border border-bd bg-bg px-[18px] py-4 transition hover:-translate-y-0.5 hover:border-home/50"
    >
      <div className="text-base font-semibold leading-relaxed">
        {nameOf(home, m.home_team_id)} <small className="text-mut">vs</small>{' '}
        <span className="text-away-ink">{nameOf(away, m.away_team_id)}</span>
      </div>
      <div>
        <ProbBar home={p.p_home} draw={p.p_draw} away={p.p_away} size="sm" />
        <div className="mt-1.5 flex justify-between text-xs text-mut">
          <span>Lean</span><span className="font-display text-ink">{leanName} {pct(lean.p)}</span>
        </div>
      </div>
      <div className="text-right">
        <div className="font-display text-xl font-extrabold">{time}</div>
        <div className="mt-1 text-[11px] leading-relaxed text-mut">O2.5 {pct(p.p_over_25)}<br />BTTS {pct(p.p_btts_yes)}</div>
      </div>
    </Link>
  )
}
```

- [ ] **Step 2: Replace `web/app/page.tsx`** — group fixtures by competition then date:

```tsx
import { getCompetitions, getTeams, getUpcomingFixtures, type FixtureRow } from '@/lib/queries'
import FixtureCard from '@/components/FixtureCard'

export const revalidate = 1800 // refresh a few times a day

export default async function FixturesPage() {
  const [rows, teams, comps] = await Promise.all([getUpcomingFixtures(), getTeams(), getCompetitions()])

  const byComp = new Map<number, FixtureRow[]>()
  for (const r of rows) {
    const list = byComp.get(r.match.competition_id) ?? []
    list.push(r)
    byComp.set(r.match.competition_id, list)
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">Upcoming</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">Fixtures</h1>
      <p className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-mut">
        Calibrated pre-match probabilities for every upcoming match across the 12 free competitions.
        We show the reasoning and keep an honest track record — not a claim to beat the bookies.
      </p>

      {rows.length === 0 && (
        <p className="mt-8 text-mut">No upcoming fixtures with predictions right now. Check back soon.</p>
      )}

      {[...byComp.entries()].map(([compId, list]) => (
        <section key={compId}>
          <div className="mb-3 mt-8 flex items-baseline justify-between">
            <span className="font-display text-lg font-bold">{comps.get(compId)?.name ?? 'Competition'}</span>
            <span className="text-xs uppercase tracking-wider text-mut">{list.length} matches</span>
          </div>
          {list.map((r) => <FixtureCard key={r.match.id} row={r} teams={teams} />)}
        </section>
      ))}
    </div>
  )
}
```

- [ ] **Step 3: Create `web/app/loading.tsx`** (instant skeleton):

```tsx
export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="h-9 w-40 animate-pulse rounded bg-surface" />
      <div className="mt-6 space-y-2.5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-[72px] animate-pulse rounded-2xl border border-bd bg-bg" />
        ))}
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Verify + commit**

Run: `npm run dev`, open `http://localhost:3000`. Expected: real upcoming fixtures grouped by competition, each with a coloured mini 1X2 bar, lean, O2.5/BTTS, kickoff; rows link to `/match/[id]`; theme toggle still works. `npm run build` succeeds.

```bash
git add web/app/page.tsx web/app/loading.tsx web/components/FixtureCard.tsx
git commit -m "web: fixtures index grouped by competition"
```

---

### Task 5: Match detail page + tabs + heatmap

**Files:**
- Create: `web/components/Heatmap.tsx`
- Create: `web/components/MatchTabs.tsx`
- Create: `web/app/match/[id]/page.tsx`

- [ ] **Step 1: Create `web/components/Heatmap.tsx`** (server; renders the stored `score_matrix`, capped at 0–5):

```tsx
export default function Heatmap({ matrix, homeName, awayName }: { matrix: number[][]; homeName: string; awayName: string }) {
  const N = 5
  let max = 0
  for (let x = 0; x <= N; x++) for (let y = 0; y <= N; y++) max = Math.max(max, matrix[x]?.[y] ?? 0)
  const cell = (v: number) => {
    const a = max > 0 ? 0.06 + (v / max) * 0.92 : 0.06
    return `rgba(198,241,53,${a.toFixed(3)})`
  }
  return (
    <div>
      <div className="grid max-w-[430px] gap-1" style={{ gridTemplateColumns: `auto repeat(${N + 1}, 1fr)` }}>
        <div />
        {Array.from({ length: N + 1 }, (_, x) => <div key={`hx${x}`} className="grid place-items-center text-[11px] text-mut">{x}</div>)}
        {Array.from({ length: N + 1 }, (_, y) => (
          <Row key={`r${y}`} y={y} n={N} cellColor={cell} matrix={matrix} />
        ))}
      </div>
      <p className="mt-3 text-xs text-mut">
        Full exact-score distribution ({homeName} goals → / {awayName} goals ↓). Individual scorelines are
        inherently low-confidence; the spread is the point.
      </p>
    </div>
  )
}

function Row({ y, n, cellColor, matrix }: { y: number; n: number; cellColor: (v: number) => string; matrix: number[][] }) {
  return (
    <>
      <div className="grid place-items-center text-[11px] text-mut">{y}</div>
      {Array.from({ length: n + 1 }, (_, x) => {
        const v = matrix[x]?.[y] ?? 0
        return <div key={`c${x}${y}`} className="grid aspect-square place-items-center rounded-[5px] text-[11px] text-[#0f0f0e]" style={{ background: cellColor(v) }}>{v > 0.04 ? Math.round(v * 100) : ''}</div>
      })}
    </>
  )
}
```

- [ ] **Step 2: Create `web/components/MatchTabs.tsx`** (`'use client'`; receives already-rendered server panels as props and toggles them):

```tsx
'use client'

import { useState, type ReactNode } from 'react'

const TABS = ['Head-to-head', 'Scorelines', 'Form', 'The model'] as const
type Tab = (typeof TABS)[number]

export default function MatchTabs({ panels }: { panels: Record<Tab, ReactNode> }) {
  const [active, setActive] = useState<Tab>('Head-to-head')
  return (
    <div>
      <div className="mt-6 flex flex-wrap gap-2 border-b border-bd">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setActive(t)}
            className={`relative mr-3.5 py-2.5 text-sm font-semibold ${active === t ? 'text-ink' : 'text-mut'}`}
          >
            {t}
            {active === t && <span className="absolute -bottom-px left-0 right-0 h-[3px] rounded bg-home" />}
          </button>
        ))}
      </div>
      <div className="pt-5" style={{ animation: 'rise .35s both' }}>{panels[active]}</div>
    </div>
  )
}
```

- [ ] **Step 3: Create `web/app/match/[id]/page.tsx`** (server; builds the panels and hands them to the client tabs). `params` is a Promise in Next 16:

```tsx
import { notFound } from 'next/navigation'
import { getCompetitions, getMatchWithPrediction, getTeams } from '@/lib/queries'
import type { Team } from '@/lib/types'
import { pct } from '@/lib/format'
import ProbBar from '@/components/ProbBar'
import Heatmap from '@/components/Heatmap'
import MatchTabs from '@/components/MatchTabs'

export const revalidate = 1800

const nm = (t: Team | undefined, id: number | null) => t?.short_name ?? t?.name ?? `#${id}`

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [row, teams, comps] = await Promise.all([
    getMatchWithPrediction(Number(id)), getTeams(), getCompetitions(),
  ])
  if (!row) notFound()
  const { match: m, pred: p } = row
  const home = nm(teams.get(m.home_team_id ?? -1), m.home_team_id)
  const away = nm(teams.get(m.away_team_id ?? -1), m.away_team_id)
  const comp = comps.get(m.competition_id)?.name ?? 'Competition'

  const panels = {
    'Head-to-head': <p className="text-[15px] text-mut">Head-to-head meetings appear here once both teams share finished matches.</p>,
    'Scorelines': (
      <div>
        <div className="mb-4 flex flex-wrap gap-2.5">
          {(p.top_scores ?? []).slice(0, 5).map((s, i) => (
            <div key={i} className="rounded-xl border border-bd bg-surface px-4 py-3 text-center">
              <b className="font-display text-2xl font-extrabold">{s.home}–{s.away}</b>
              <span className="mt-0.5 block text-xs text-mut">{pct(s.prob)}</span>
            </div>
          ))}
        </div>
        {p.score_matrix && <Heatmap matrix={p.score_matrix} homeName={home} awayName={away} />}
      </div>
    ),
    'Form': <p className="text-[15px] text-mut">Last-five form appears here.</p>,
    'The model': (
      <p className="max-w-[60ch] text-base leading-relaxed text-ink/90">
        {p.reasoning ?? 'No reasoning available for this fixture yet.'}
        <span className="mt-3.5 block text-xs uppercase tracking-wider text-mut">Generated from the model’s numbers · Dixon–Coles v1</span>
      </p>
    ),
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-9">
      <div className="rounded-3xl border border-bd bg-bg px-8 py-9">
        <div className="text-xs uppercase tracking-[0.18em] text-mut">{comp}</div>
        <h1 className="mt-2.5 font-display text-[46px] font-extrabold leading-[0.98] tracking-tight">
          {home} <em className="not-italic text-mut">vs</em><br /><span className="text-away">{away}</span>
        </h1>
        <div className="mt-6"><ProbBar home={p.p_home} draw={p.p_draw} away={p.p_away} /></div>
        <div className="mt-4 grid grid-cols-2 gap-3.5">
          <Market k="Over / Under 2.5" yes={p.p_over_25} yesLabel="Over" noLabel="Under" color="--home" />
          <Market k="Both teams to score" yes={p.p_btts_yes} yesLabel="Yes" noLabel="No" color="--draw" />
        </div>
        <MatchTabs panels={panels} />
      </div>
    </div>
  )
}

function Market({ k, yes, yesLabel, noLabel, color }: { k: string; yes: number; yesLabel: string; noLabel: string; color: string }) {
  return (
    <div className="rounded-2xl border border-bd bg-surface px-4 py-3.5">
      <div className="text-[11px] uppercase tracking-wider text-mut">{k}</div>
      <div className="mt-2.5 flex h-2.5 overflow-hidden rounded" style={{ background: 'var(--bd)' }}>
        <div style={{ width: `${yes * 100}%`, background: `var(${color})`, transformOrigin: 'left', animation: 'grow .9s cubic-bezier(.16,1,.3,1) both' }} />
      </div>
      <div className="mt-2 flex justify-between text-[13px] text-mut">
        <span>{yesLabel} <b className="font-display text-ink">{pct(yes)}</b></span>
        <span>{noLabel} <b className="font-display text-ink">{pct(1 - yes)}</b></span>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Verify + commit**

Run: `npm run dev`, click a fixture from `/`. Expected: headline (away tinted red), animated 1X2 bar, the two market cards, and working tabs — Scorelines shows top-5 tiles + the heatmap, The model shows the reasoning paragraph. Works in dark and light. `npm run build` succeeds.

```bash
git add web/components/Heatmap.tsx web/components/MatchTabs.tsx web/app/match/[id]/page.tsx
git commit -m "web: match detail page with tabs, scoreline heatmap, reasoning"
```

---

### Task 6: Final verification pass

- [ ] **Step 1:** `npm run build` from `web/` — expected: compiles, no type errors, both routes (`/`, `/match/[id]`) build.
- [ ] **Step 2:** Manual QA against the live DB: load `/`, open 3 different matches, flip dark/light on each, confirm numbers match the DB (`p_home` etc.) and no console errors. (Optionally run the `/qa` skill.)
- [ ] **Step 3:** Confirm no client-side calls to football-data.org or the model (Network tab shows only Supabase reads + Next assets).
- [ ] **Step 4: Commit any fixes**, then stop. Plan 2 (`/results` + `/calibration`) follows.

---

## Notes for the executor

- **H2H and Form tabs** are stubbed in this plan (placeholder copy) because they need per-team finished-match queries; they're fleshed out in Plan 2 alongside the results page (same query helpers). The Scorelines + Model tabs are fully live now.
- If `getUpcomingFixtures` returns `[]` (e.g. European leagues are off-season), that's expected — the empty state copy covers it; verify against an in-season competition (Brazil Série A was populated).
- Keep all colour in tokens; never hardcode hex in components except inside the SVG/heatmap intensity calc.
