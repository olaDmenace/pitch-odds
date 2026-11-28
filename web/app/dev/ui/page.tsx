import type { Metadata } from 'next'
import { Suspense } from 'react'
import FixturesBoard, { type CompVM } from '@/components/FixturesBoard'
import HeroCall from '@/components/HeroCall'
import ProbBar from '@/components/ProbBar'
import Block from '@/components/ui/Block'
import Button from '@/components/ui/Button'
import Chip, { LockIcon } from '@/components/ui/Chip'
import Label from '@/components/ui/Label'
import Numeral from '@/components/ui/Numeral'
import Skeleton from '@/components/ui/Skeleton'
import TickBar from '@/components/ui/TickBar'
import { lean1x2, leanExplanation } from '@/lib/format'
import type { FixtureVM } from '@/lib/fixtures'

// TEMPORARY (redesign phase 2): every primitive and the home components, rendered with SAMPLE
// data in both themes. Removed in the cleanup phase. Never indexed, never linked.
export const metadata: Metadata = { title: 'UI kit', robots: { index: false, follow: false } }

const sample = (
  id: number,
  compId: number,
  home: string,
  away: string,
  p: [number, number, number],
  over: number,
  btts: number,
  hoursAhead: number
): FixtureVM => {
  const lean = lean1x2(...p)
  const leanName =
    lean.kind === 'tight' ? 'Too close to call' : lean.side === 'home' ? home : lean.side === 'away' ? away : 'Draw'
  return {
    id,
    compId,
    iso: new Date(Date.UTC(2026, 11, 5, 12 + hoursAhead)).toISOString(),
    home,
    away,
    homeCrest: null,
    awayCrest: null,
    leanName,
    leanP: lean.p,
    leanKind: lean.kind,
    leanWhy: leanExplanation(home, away, ...p, lean),
    pHome: p[0],
    pDraw: p[1],
    pAway: p[2],
    pOver: over,
    pBtts: btts,
  }
}

const ITEMS: FixtureVM[] = [
  sample(1, 2021, 'Arsenal', 'Burnley', [0.71, 0.18, 0.11], 0.58, 0.41, 0),
  sample(2, 2021, 'Brentford', 'Aston Villa', [0.36, 0.28, 0.36], 0.52, 0.56, 2),
  sample(3, 2014, 'Girona', 'Real Madrid', [0.19, 0.23, 0.58], 0.61, 0.55, 5),
  sample(4, 2014, 'Sevilla', 'Valencia', [0.44, 0.29, 0.27], 0.43, 0.49, 7),
  sample(5, 2019, 'Inter', 'Lecce', [0.74, 0.17, 0.09], 0.6, 0.38, 26),
  sample(6, 2002, 'Mainz', 'Bayern', [0.14, 0.19, 0.67], 0.68, 0.57, 28),
]
const COMPS: CompVM[] = [
  { id: 2021, name: 'Premier League', count: 2 },
  { id: 2014, name: 'La Liga', count: 2 },
  { id: 2019, name: 'Serie A', count: 1 },
  { id: 2002, name: 'Bundesliga', count: 1 },
]

export default function DevUi() {
  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Sample data · not real predictions</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>UI kit</span>
        </span>
      </h1>

      <div className="mt-8 grid items-start gap-3 lg:grid-cols-12 lg:gap-6">
        <div className="lg:col-span-8">
          <HeroCall f={ITEMS[4]} competition="Serie A" />
        </div>
        <aside className="grid gap-3 lg:col-span-4">
          <Block tone="inv" radius="lg">
            <Label>Track record</Label>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div>
                <Numeral value="4,812" size="md" />
                <Label className="mt-1.5">Backtested</Label>
              </div>
              <div>
                <Numeral value="0.198" size="md" className="text-hero" />
                <Label className="mt-1.5">RPS</Label>
              </div>
              <div>
                <Numeral value={8} unit="/8" size="md" />
                <Label className="mt-1.5">Beat baselines</Label>
              </div>
            </div>
          </Block>
          <Block>
            <Label>Chips</Label>
            <div className="mt-3 flex flex-wrap gap-2">
              <Chip variant="solid">All 14</Chip>
              <Chip>La Liga 4</Chip>
              <Chip variant="hit">Hit</Chip>
              <Chip variant="miss">Miss</Chip>
              <Chip variant="pending">Pending</Chip>
              <Chip variant="pro">
                <LockIcon /> Pro
              </Chip>
              <Chip variant="live">Live</Chip>
              <Chip variant="info">Market</Chip>
              <Chip variant="caution">Low confidence</Chip>
            </div>
          </Block>
        </aside>
      </div>

      <h2 className="t-display-md mt-12">Primitives</h2>
      <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        <Block>
          <Label>Buttons</Label>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button arrow>Open match</Button>
            <Button variant="signal">Add to mix</Button>
            <Button variant="hero">Go Pro</Button>
            <Button variant="ghost">Retry</Button>
            <Button size="sm">Small</Button>
          </div>
        </Block>
        <Block>
          <Label>Tick bars</Label>
          <div className="mt-3 grid gap-3">
            <TickBar value={0.61} label="61 percent" />
            <TickBar value={0.38} tone="info" label="38 percent, market" />
            <TickBar value={0.74} size="lg" tone="signal" label="74 percent" />
            <ProbBar home={0.58} draw={0.23} away={0.19} size="sm" />
          </div>
        </Block>
        <Block>
          <Label>Numerals</Label>
          <div className="mt-3 flex items-end gap-5">
            <Numeral value={71} unit="%" size="lg" countUp />
            <Numeral value={58} unit="%" size="md" countUp className="text-signal" />
            <Numeral value={23} unit="%" size="sm" />
          </div>
        </Block>
        <Block>
          <Label>Skeleton</Label>
          <div className="mt-3 grid gap-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-10 w-3/5" />
            <Skeleton className="h-3" />
          </div>
        </Block>
        <Block tone="signal">
          <Label>Signal block</Label>
          <div className="t-display-sm mt-2">The call</div>
        </Block>
        <Block tone="surface" className="border-l-[3px] border-signal">
          <Label>Error state</Label>
          <p className="mt-2 text-[14px]">Could not load live scores.</p>
          <Button variant="ghost" size="sm" className="mt-3">
            Retry
          </Button>
        </Block>
      </div>

      <h2 className="t-display-md mt-12">1X2, match page size</h2>
      <div className="mt-4 max-w-[760px]">
        <ProbBar home={0.58} draw={0.23} away={0.19} />
      </div>

      <h2 className="t-display-md mt-12">Fixtures board</h2>
      <Suspense fallback={null}>
        <FixturesBoard items={ITEMS} comps={COMPS} />
      </Suspense>
    </div>
  )
}
