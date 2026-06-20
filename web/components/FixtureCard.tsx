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
