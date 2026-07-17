import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getCompetitions, getTeamFixtures, getTeams } from '@/lib/queries'
import { lean1x2, leanText, outcomeChar, pct } from '@/lib/format'
import type { Match, Team } from '@/lib/types'
import TeamLogo from '@/components/TeamLogo'

export const revalidate = 1800

const nm = (t: Team | undefined, id: number | null) => t?.short_name ?? t?.name ?? `#${id}`

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const teams = await getTeams()
  const team = teams.get(Number(id))
  if (!team) return { title: 'Team' }
  const title = `${team.name} — predictions & track record`
  const description = `Upcoming ${team.name} fixtures with calibrated pre-match probabilities, plus how our calls for them have actually done.`
  return { title, description, openGraph: { title, description }, twitter: { title, description } }
}

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const teamId = Number(id)
  const [teams, comps, data] = await Promise.all([
    getTeams(),
    getCompetitions(),
    getTeamFixtures(Number(id)),
  ])
  const team = teams.get(teamId)
  if (!team) notFound()

  const hits = data.results.filter((r) => r.score.hit_1x2).length
  const total = data.results.length

  const opp = (m: Match) => (m.home_team_id === teamId ? m.away_team_id : m.home_team_id)
  const venue = (m: Match) => (m.home_team_id === teamId ? 'H' : 'A')

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">Team</div>
      <h1 className="mt-2 inline-flex items-center gap-3 font-display text-[34px] font-extrabold tracking-tight">
        <TeamLogo src={team.crest_url} name={team.name} size={34} />
        {team.name}
      </h1>

      {data.form.length > 0 && (
        <div className="mt-3 flex items-center gap-1.5">
          <span className="mr-1 text-xs uppercase tracking-wider text-mut">Form</span>
          {data.form.map((m, i) => {
            const o = outcomeChar(teamId, m.home_team_id, m.home_goals ?? 0, m.away_goals ?? 0)
            const bg = o === 'W' ? 'var(--home)' : o === 'D' ? 'var(--draw)' : 'var(--away)'
            const color = o === 'W' ? 'var(--on-home)' : '#fff'
            return (
              <span
                key={i}
                title={`${m.home_goals}–${m.away_goals}`}
                className="grid h-7 w-7 place-items-center rounded-md text-xs font-bold"
                style={{ background: bg, color }}
              >
                {o}
              </span>
            )
          })}
          <span className="ml-1 text-xs text-mut">most recent first</span>
        </div>
      )}

      {total > 0 && (
        <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-mut">
          Of our last {total} resolved 1X2 calls involving {team.short_name ?? team.name},{' '}
          <span className="text-ink">{hits} were correct</span> ({pct(hits / total)}). Calibration,
          not profit — see <Link href="/results" className="text-home">Results</Link>.
        </p>
      )}

      <h2 className="mt-9 font-display text-lg font-bold">Upcoming</h2>
      {data.upcoming.length === 0 ? (
        <p className="mt-2 text-[15px] text-mut">No upcoming fixtures with a prediction right now.</p>
      ) : (
        <div className="mt-3">
          {data.upcoming.map(({ match: m, pred: p }) => {
            const o = teams.get(opp(m) ?? -1)
            const lean = lean1x2(p.p_home, p.p_draw, p.p_away)
            const leanName =
              lean.kind === 'tight'
                ? 'Too close'
                : lean.side === 'home'
                  ? nm(teams.get(m.home_team_id ?? -1), m.home_team_id)
                  : lean.side === 'away'
                    ? nm(teams.get(m.away_team_id ?? -1), m.away_team_id)
                    : 'Draw'
            const when = new Date(m.utc_date).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
            })
            return (
              <Link
                key={m.id}
                href={`/match/${m.id}`}
                className="flex items-center justify-between gap-3 border-t border-bd py-3 text-[15px] transition first:border-t-0 hover:text-home"
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <span className="w-5 shrink-0 text-xs text-mut">{venue(m)}</span>
                  <TeamLogo src={o?.crest_url ?? null} name={nm(o, opp(m))} />
                  <span className="truncate">{nm(o, opp(m))}</span>
                  <span className="text-xs text-mut">· {comps.get(m.competition_id)?.name ?? ''}</span>
                </span>
                <span className="shrink-0 text-right text-[13px] text-mut">
                  <span className="font-display text-ink">{leanText(leanName, lean.p, lean.kind)}</span>
                  <span className="ml-2">{when}</span>
                </span>
              </Link>
            )
          })}
        </div>
      )}

      <h2 className="mt-9 font-display text-lg font-bold">Recent calls</h2>
      {data.results.length === 0 ? (
        <p className="mt-2 text-[15px] text-mut">No resolved predictions for this team yet.</p>
      ) : (
        <div className="mt-3">
          {data.results.map(({ match: m, score: s }) => {
            const o = teams.get(opp(m) ?? -1)
            const lean = lean1x2(s.p_home, s.p_draw, s.p_away)
            const leanName =
              lean.kind === 'tight'
                ? 'Too close'
                : lean.side === 'home'
                  ? nm(teams.get(m.home_team_id ?? -1), m.home_team_id)
                  : lean.side === 'away'
                    ? nm(teams.get(m.away_team_id ?? -1), m.away_team_id)
                    : 'Draw'
            return (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 border-t border-bd py-3 text-[15px] first:border-t-0"
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <span className="w-5 shrink-0 text-xs text-mut">{venue(m)}</span>
                  <TeamLogo src={o?.crest_url ?? null} name={nm(o, opp(m))} />
                  <span className="truncate">{nm(o, opp(m))}</span>
                  <b className="font-display">
                    {s.home_goals}–{s.away_goals}
                  </b>
                </span>
                <span className="inline-flex shrink-0 items-center gap-2 text-[13px] text-mut">
                  <span>we said <span className="text-ink">{leanText(leanName, lean.p, lean.kind)}</span></span>
                  <span
                    className={`grid h-6 w-6 place-items-center rounded-md text-xs font-extrabold ${
                      s.hit_1x2 ? 'bg-home text-on-home' : 'bg-away/20 text-away-ink'
                    }`}
                  >
                    {s.hit_1x2 ? '✓' : '✕'}
                  </span>
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
