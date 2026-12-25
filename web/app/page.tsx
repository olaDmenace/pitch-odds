import { Suspense } from 'react'
import {
  getCompetitions,
  getNextFixture,
  getSimCompetitionIds,
  getTeams,
  getUpcomingFixtures,
} from '@/lib/queries'
import { toFixtureVM, type FixtureVM } from '@/lib/fixtures'
import FixturesBoard, { type CompVM } from '@/components/FixturesBoard'
import HeroCall, { pickHeroThisWeek } from '@/components/HeroCall'
import TrackRecordStrip from '@/components/TrackRecordStrip'
import SlipsTeaser from '@/components/SlipsTeaser'
import AppCard from '@/components/AppCard'
import LiveNowStrip from '@/components/LiveNowStrip'
import TierComparison from '@/components/TierComparison'
import JsonLd from '@/components/JsonLd'
import { abs } from '@/lib/seo'
import Label from '@/components/ui/Label'
import Skeleton, { SkeletonGroup } from '@/components/ui/Skeleton'

export const revalidate = 1800 // refresh a few times a day

export default async function FixturesPage() {
  const [rows, teams, comps, simIds] = await Promise.all([
    getUpcomingFixtures(),
    getTeams(),
    getCompetitions(),
    getSimCompetitionIds(),
  ])

  const items: FixtureVM[] = rows.map(({ match, pred }) => toFixtureVM(match, pred, teams, simIds))

  // Competitions in first-appearance (chronological) order, with counts, for the filter chips.
  const order: number[] = []
  const counts = new Map<number, number>()
  for (const it of items) {
    if (!counts.has(it.compId)) order.push(it.compId)
    counts.set(it.compId, (counts.get(it.compId) ?? 0) + 1)
  }
  const compVMs: CompVM[] = order.map((id) => ({
    id,
    name: comps.get(id)?.name ?? 'Competition',
    count: counts.get(id)!,
    emblem: comps.get(id)?.emblem_url ?? null,
    lowConfidence: simIds.has(id),
  }))

  // ISR-rendered, so "now" is the last revalidation - at most 30 minutes old.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now()
  const heroPick = pickHeroThisWeek(items, now)
  const hero = heroPick?.f ?? null
  const today = new Date(now).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      {/* The next matches as a list search engines can read: each one links to its own page. */}
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: 'Upcoming football predictions',
          itemListElement: items.slice(0, 20).map((it, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: `${it.home} vs ${it.away} prediction`,
            url: abs(`/match/${it.id}`),
          })),
        }}
      />
      <Label>
        {today} · {items.length} match{items.length === 1 ? '' : 'es'} rated
      </Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Football predictions</span>
        </span>
      </h1>
      <p className="t-body-lg mt-3 max-w-[58ch] text-mut">
        Every upcoming match rated before you bet: the pick, how strong it is, and how it
        compares with bookmaker prices. Every result is scored in public afterwards.
      </p>

      <LiveNowStrip />

      {/* Main 8/12 + side rail 4/12 from 1024px; one column below. The rail spans both rows
          and the second row takes the slack (auto / 1fr), so the fixtures start right under
          the hero instead of waiting for the taller rail to end. Source order is hero, rail,
          fixtures: that is the reading order on a phone. */}
      <div className="mt-8 grid items-start gap-3 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-x-6 lg:gap-y-0">
        <div className="lg:col-span-8 lg:col-start-1 lg:row-start-1">
          {hero ? (
            <HeroCall
              f={hero}
              competition={comps.get(hero.compId)?.name ?? 'Competition'}
              thisWeek={heroPick?.thisWeek ?? false}
            />
          ) : (
            <SeasonBreakNote />
          )}
        </div>
        <aside className="grid gap-3 [@media(min-height:940px)]:lg:sticky [@media(min-height:940px)]:lg:top-20 lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-1">
          <Suspense fallback={null}>
            <TrackRecordStrip />
          </Suspense>
          <Suspense fallback={null}>
            <SlipsTeaser />
          </Suspense>
          <AppCard />
        </aside>
        {items.length > 0 && (
          <div className="min-w-0 lg:col-span-8 lg:col-start-1 lg:row-start-2">
            <Suspense fallback={<BoardSkeleton />}>
              <FixturesBoard items={items} comps={compVMs} />
            </Suspense>
          </div>
        )}
      </div>

      <TierComparison />
    </div>
  )
}

function BoardSkeleton() {
  return (
    <SkeletonGroup className="mt-10 grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))]">
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-[214px] rounded-md!" />
      ))}
    </SkeletonGroup>
  )
}

// An empty slate must explain itself: bare "no fixtures" reads as breakage, a dated
// season-break note reads as honesty.
async function SeasonBreakNote() {
  const next = await getNextFixture()
  const when = next
    ? new Date(next.utc_date).toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      })
    : null
  return (
    <div className="rounded-lg bg-bg p-5 sm:p-6 lg:p-8">
      <div className="t-display-xl text-faint" aria-hidden="true">
        00
      </div>
      {when ? (
        <p className="t-body-lg mt-3 max-w-[56ch] text-mut">
          Season break - no fixtures in our competitions right now. Next slate:{' '}
          <b className="text-ink">{when}</b>
          {next?.competitionName ? ` (${next.competitionName})` : ''}. The track record and every
          settled slip stay open in the meantime.
        </p>
      ) : (
        <p className="t-body-lg mt-3 max-w-[56ch] text-mut">
          No upcoming fixtures with predictions right now. Check back soon.
        </p>
      )}
    </div>
  )
}
