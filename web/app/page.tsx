import { getCompetitions, getSimCompetitionIds, getTeams, getUpcomingFixtures } from '@/lib/queries'
import { lean1x2 } from '@/lib/format'
import type { Team } from '@/lib/types'
import FixturesBoard, { type CompVM, type FixtureVM } from '@/components/FixturesBoard'

export const revalidate = 1800 // refresh a few times a day

const nameOf = (t: Team | undefined, id: number | null) => t?.short_name ?? t?.name ?? `#${id}`

export default async function FixturesPage() {
  const [rows, teams, comps, simIds] = await Promise.all([
    getUpcomingFixtures(),
    getTeams(),
    getCompetitions(),
    getSimCompetitionIds(),
  ])

  const items: FixtureVM[] = rows.map(({ match: m, pred: p }) => {
    const home = nameOf(teams.get(m.home_team_id ?? -1), m.home_team_id)
    const away = nameOf(teams.get(m.away_team_id ?? -1), m.away_team_id)
    const lean = lean1x2(p.p_home, p.p_draw, p.p_away)
    return {
      id: m.id,
      compId: m.competition_id,
      iso: m.utc_date,
      home,
      away,
      leanName: lean.side === 'home' ? home : lean.side === 'away' ? away : 'Draw',
      leanP: lean.p,
      pHome: p.p_home,
      pDraw: p.p_draw,
      pAway: p.p_away,
      pOver: p.p_over_25,
      pBtts: p.p_btts_yes,
    }
  })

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

      {items.length === 0 ? (
        <p className="mt-8 text-mut">No upcoming fixtures with predictions right now. Check back soon.</p>
      ) : (
        <FixturesBoard items={items} comps={compVMs} />
      )}
    </div>
  )
}
