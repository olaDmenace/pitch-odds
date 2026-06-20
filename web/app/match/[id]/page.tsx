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
