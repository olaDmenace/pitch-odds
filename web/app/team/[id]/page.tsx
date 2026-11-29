import JsonLd from '@/components/JsonLd'
import { abs, breadcrumbLd, pageMeta } from '@/lib/seo'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getCompetitions, getTeamFixtures, getTeams } from '@/lib/queries'
import { lean1x2, leanText, outcomeChar, pct } from '@/lib/format'
import { pctInt } from '@/lib/ticks'
import type { Match, Team } from '@/lib/types'
import TeamLogo from '@/components/TeamLogo'
import EmptyNote from '@/components/EmptyNote'
import Block from '@/components/ui/Block'
import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import Label from '@/components/ui/Label'
import Numeral from '@/components/ui/Numeral'
import Reveal from '@/components/ui/Reveal'
import TickBar from '@/components/ui/TickBar'

export const revalidate = 3600

// Form chips are equal weight and always carry their letter - colour is never the only signal.
const FORM = {
  W: { variant: 'hit', word: 'win' },
  D: { variant: 'pending', word: 'draw' },
  L: { variant: 'miss', word: 'loss' },
} as const

const nm = (t: Team | undefined, id: number | null) => t?.short_name ?? t?.name ?? `#${id}`

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const teams = await getTeams()
  const team = teams.get(Number(id))
  if (!team) return pageMeta({ title: 'Team not found', description: 'That team does not exist.', path: `/team/${id}`, index: false })
  return pageMeta({
    title: `${team.name} predictions, fixtures and record`,
    description: `Upcoming ${team.name} fixtures with win, draw and goals probabilities, recent form, and how our predictions for ${team.short_name ?? team.name} have actually done.`,
    path: `/team/${team.id}`,
  })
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
  const venueWord = (m: Match) => (venue(m) === 'H' ? 'Home' : 'Away')
  const short = team.short_name ?? team.name

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'SportsTeam',
          name: team.name,
          sport: 'Association football',
          url: abs(`/team/${team.id}`),
          ...(team.crest_url ? { logo: team.crest_url } : {}),
        }}
      />
      <JsonLd data={breadcrumbLd([['Teams', '/teams'], [team.name, `/team/${team.id}`]])} />
      <Label>Team</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>
            <span className="flex items-center gap-3">
              <TeamLogo src={team.crest_url} name={team.name} size={44} />
              {team.name}
            </span>
          </span>
        </span>
      </h1>

      {(data.form.length > 0 || total > 0) && (
        <div className="mt-6 grid items-start gap-3 lg:grid-cols-12 lg:gap-6">
          {data.form.length > 0 && (
            <Block className="anim-rise lg:col-span-5" style={{ '--delay': '60ms' }}>
              <div className="flex items-baseline justify-between gap-3">
                <Label>Form</Label>
                <span className="t-label">Most recent first</span>
              </div>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {data.form.map((m, i) => {
                  const o = outcomeChar(teamId, m.home_team_id, m.home_goals ?? 0, m.away_goals ?? 0)
                  return (
                    <li key={i} title={`${m.home_goals}–${m.away_goals}`}>
                      <Chip variant={FORM[o].variant} className="w-9 justify-center px-0!">
                        {o}
                        <span className="sr-only">
                          , {FORM[o].word} {m.home_goals}–{m.away_goals}
                        </span>
                      </Chip>
                    </li>
                  )
                })}
              </ul>
              <p className="mt-3 text-[12.5px] text-mut">W win · D draw · L loss</p>
            </Block>
          )}

          {total > 0 && (
            <Block className="anim-rise lg:col-span-7" style={{ '--delay': '100ms' }}>
              <Label>Our 1X2 calls for {short}</Label>
              <div className="mt-3 flex items-end gap-4">
                <Numeral value={hits} unit={`/${total}`} size="lg" />
                <TickBar
                  value={hits / total}
                  label={`${hits} of ${total} calls correct, ${pct(hits / total)}`}
                  className="mb-1 min-w-0 flex-1"
                />
              </div>
              <p className="mt-3 max-w-[60ch] text-[14px] leading-relaxed text-mut">
                Of our last {total} resolved 1X2 calls involving {short},{' '}
                <span className="font-bold text-ink">{hits} were correct</span> ({pct(hits / total)}).
                Calibration, not profit - see{' '}
                <Link href="/results" className="text-signal-ink underline underline-offset-2">
                  Results
                </Link>
                .
              </p>
            </Block>
          )}
        </div>
      )}

      <h2 className="t-display-sm mt-12">Upcoming</h2>
      {data.upcoming.length === 0 ? (
        <EmptyNote
          className="mt-3"
          action={
            <Button href="/" variant="ghost" arrow>
              All fixtures
            </Button>
          }
        >
          No upcoming fixtures with a prediction right now.
        </EmptyNote>
      ) : (
        <div className="anim-stagger-rows mt-3 grid gap-2">
          {data.upcoming.map(({ match: m, pred: p }, i) => {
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
            const tight = lean.kind === 'tight'
            const comp = comps.get(m.competition_id)?.name ?? ''
            return (
              <Link
                key={m.id}
                href={`/match/${m.id}`}
                className="lift press grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 rounded-[12px] bg-bg px-3.5 py-2.5 sm:grid-cols-[1fr_minmax(120px,220px)_auto]"
                style={{ '--i': i } as React.CSSProperties}
              >
                <span className="min-w-0">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="t-label w-4 shrink-0" title={venueWord(m)}>
                      {venue(m)}
                    </span>
                    <TeamLogo src={o?.crest_url ?? null} name={nm(o, opp(m))} size={22} />
                    <span className="t-team truncate">{nm(o, opp(m))}</span>
                  </span>
                  <span className="mt-0.5 block truncate pl-6 text-[12.5px] text-mut">
                    {when}
                    {comp ? ` · ${comp}` : ''}
                  </span>
                </span>
                <TickBar
                  value={lean.p}
                  size="sm"
                  tone={tight ? 'ink' : 'signal'}
                  label={
                    tight
                      ? `Too close to call, strongest outcome ${pct(lean.p)}`
                      : leanText(leanName, lean.p, lean.kind)
                  }
                  className="order-3 col-span-2 sm:order-none sm:col-span-1"
                />
                <span className="text-right">
                  <span className="t-label block">{tight ? 'Too close to call' : leanName}</span>
                  <Numeral
                    value={pctInt(lean.p)}
                    unit="%"
                    size="md"
                    className={tight ? '' : 'text-signal'}
                  />
                </span>
              </Link>
            )
          })}
        </div>
      )}

      <h2 className="t-display-sm mt-12">Recent calls</h2>
      {data.results.length === 0 ? (
        <EmptyNote
          className="mt-3"
          action={
            <Button href="/results" variant="ghost" arrow>
              All results
            </Button>
          }
        >
          No resolved predictions for this team yet.
        </EmptyNote>
      ) : (
        <Reveal>
          <ul className="mt-3 divide-y divide-bd border-y border-bd">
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
                <li key={m.id} className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="t-label w-4 shrink-0" title={venueWord(m)}>
                      {venue(m)}
                    </span>
                    <TeamLogo src={o?.crest_url ?? null} name={nm(o, opp(m))} size={22} />
                    <span className="t-team truncate">{nm(o, opp(m))}</span>
                    <b className="t-num-sm shrink-0">
                      {s.home_goals}–{s.away_goals}
                    </b>
                  </span>
                  <span className="flex shrink-0 items-center gap-3 text-[13px] text-mut">
                    <span>
                      we said{' '}
                      <span className="font-bold text-ink">{leanText(leanName, lean.p, lean.kind)}</span>
                    </span>
                    <Chip variant={s.hit_1x2 ? 'hit' : 'miss'} size="sm" className="w-12 justify-center px-0!">
                      {s.hit_1x2 ? 'Hit' : 'Miss'}
                    </Chip>
                  </span>
                </li>
              )
            })}
          </ul>
        </Reveal>
      )}
    </div>
  )
}
