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
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-11">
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
          <div className="mb-3 mt-9 flex items-baseline justify-between">
            <span className="font-display text-lg font-bold">{comps.get(compId)?.name ?? 'Competition'}</span>
            <span className="text-xs uppercase tracking-wider text-mut">{list.length} matches</span>
          </div>
          <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(290px,1fr))]">
            {list.map((r) => <FixtureCard key={r.match.id} row={r} teams={teams} />)}
          </div>
        </section>
      ))}
    </div>
  )
}
