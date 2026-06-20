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
  const when = new Date(m.utc_date)
  const date = when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
  const time = when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

  return (
    <Link
      href={`/match/${m.id}`}
      className="flex flex-col gap-3 rounded-2xl border border-bd bg-bg p-[18px] transition hover:-translate-y-0.5 hover:border-home/50"
    >
      <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.1em] text-mut">
        <span>{date}</span>
        <span>{time}</span>
      </div>
      <div className="text-[15px] font-semibold leading-snug">
        {nameOf(home, m.home_team_id)} <span className="text-mut">vs</span>{' '}
        <span className="text-away-ink">{nameOf(away, m.away_team_id)}</span>
      </div>
      <ProbBar home={p.p_home} draw={p.p_draw} away={p.p_away} size="sm" />
      <div className="flex items-center justify-between text-xs text-mut">
        <span className="font-display text-ink">{leanName} {pct(lean.p)}</span>
        <span>O2.5 {pct(p.p_over_25)} · BTTS {pct(p.p_btts_yes)}</span>
      </div>
    </Link>
  )
}
