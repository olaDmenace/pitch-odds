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
import TrackRecordStrip from '@/components/TrackRecordStrip'
import LiveNowStrip from '@/components/LiveNowStrip'
import TierComparison from '@/components/TierComparison'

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

  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">Upcoming</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">Fixtures</h1>
      <p className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-mut">
        Calibrated pre-match probabilities for every upcoming match across the 12 free competitions.
        We show the reasoning and keep an honest track record — not a claim to beat the bookies.
      </p>

      <LiveNowStrip />

      <Suspense fallback={null}>
        <TrackRecordStrip />
      </Suspense>

      {items.length === 0 ? (
        <SeasonBreakNote />
      ) : (
        <Suspense fallback={<p className="mt-8 text-mut">Loading fixtures…</p>}>
          <FixturesBoard items={items} comps={compVMs} />
        </Suspense>
      )}

      <TierComparison />
    </div>
  )
}

// An empty slate must explain itself: bare "no fixtures" reads as breakage, a dated
// season-break note reads as honesty.
async function SeasonBreakNote() {
  const next = await getNextFixture()
  if (!next) {
    return (
      <p className="mt-8 text-mut">No upcoming fixtures with predictions right now. Check back soon.</p>
    )
  }
  const when = new Date(next.utc_date).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
  return (
    <p className="mt-8 max-w-[62ch] text-[15px] leading-relaxed text-mut">
      Season break — no fixtures in our competitions right now. Next slate:{' '}
      <b className="text-ink">{when}</b>
      {next.competitionName ? ` (${next.competitionName})` : ''}. The track record and every
      settled slip stay open below in the meantime.
    </p>
  )
}
