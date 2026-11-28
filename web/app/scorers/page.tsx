import type { Metadata } from 'next'
import Link from 'next/link'
import { getCompetitions, getTeams, getTopScorers } from '@/lib/queries'
import TeamLogo from '@/components/TeamLogo'
import EmptyNote from '@/components/EmptyNote'
import Button from '@/components/ui/Button'
import Label from '@/components/ui/Label'
import Numeral from '@/components/ui/Numeral'
import Reveal from '@/components/ui/Reveal'
import TickBar from '@/components/ui/TickBar'

export const revalidate = 3600

const title = 'Top scorers — every competition we cover'
const description =
  'Golden-boot races across the Premier League, Champions League, Brasileirão, World Cup and more — goals, penalties and assists, refreshed daily.'

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description },
  twitter: { title, description },
}

// League seasons span two years ("2025-26"); tournaments are a single year ("2026").
function seasonLabel(year: number, compCode: string | undefined) {
  const oneYear = compCode === 'WC' || compCode === 'EC'
  return oneYear ? String(year) : `${year}-${String((year + 1) % 100).padStart(2, '0')}`
}

export default async function ScorersPage() {
  const [byComp, comps, teams] = await Promise.all([
    getTopScorers(),
    getCompetitions(),
    getTeams(),
  ])

  // Stable, readable order: alphabetical by competition name.
  const sections = [...byComp.entries()]
    .map(([compId, rows]) => ({ comp: comps.get(compId), rows }))
    .filter((s) => s.comp && s.rows.length > 0)
    .sort((a, b) => a.comp!.name.localeCompare(b.comp!.name))

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Golden boot</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Top scorers</span>
        </span>
      </h1>
      <p className="t-body-lg mt-3 max-w-[58ch] text-mut">
        The scoring races in every competition we cover, straight from the official data -
        refreshed daily. Off-season leagues show the season just finished.
      </p>

      {sections.length === 0 && (
        <EmptyNote
          className="mt-8"
          action={
            <Button href="/" variant="ghost" arrow>
              All fixtures
            </Button>
          }
        >
          No scorer tables to show right now.
        </EmptyNote>
      )}

      <div className="grid gap-x-6 lg:grid-cols-2">
        {sections.map(({ comp, rows }) => {
          const top = Math.max(1, ...rows.map((r) => r.goals))
          return (
            <Reveal key={comp!.id} className="mt-10 min-w-0">
              <section>
                <div className="flex items-end justify-between gap-3">
                  <h2 className="t-display-sm flex min-w-0 items-center gap-2.5">
                    <TeamLogo src={comp!.emblem_url} name={comp!.name} size={26} />
                    <span className="truncate">{comp!.name}</span>
                  </h2>
                  <span className="t-label shrink-0 pb-1">
                    {seasonLabel(rows[0].season_year, comp!.code)}
                  </span>
                </div>
                <div className="no-scrollbar mt-3 overflow-x-auto">
                  <table className="w-full min-w-[460px] border-collapse">
                    <thead>
                      <tr className="border-b border-bd">
                        <th className="t-label py-2 pr-2 text-left">#</th>
                        <th className="t-label py-2 text-left">Player</th>
                        <th className="t-label px-3 py-2 text-right">Goals</th>
                        <th className="t-label px-3 py-2 text-right">Pens</th>
                        <th className="t-label px-3 py-2 text-right">Assists</th>
                        <th className="t-label py-2 pl-3 text-right">Apps</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => {
                        const team = r.team_id ? teams.get(r.team_id) : undefined
                        return (
                          <tr key={r.player_name} className="h-14 border-b border-bd">
                            <td className="t-num-sm pr-2 text-mut">{i + 1}</td>
                            <td className="py-1.5">
                              <span className="flex min-w-0 items-center gap-2">
                                <TeamLogo src={team?.crest_url ?? null} name={team?.name ?? ''} size={22} />
                                <span className="min-w-0">
                                  <span className="t-team block truncate">{r.player_name}</span>
                                  {team && (
                                    <Link
                                      href={`/team/${team.id}`}
                                      className="block truncate text-[12.5px] text-mut hover:text-ink"
                                    >
                                      {team.short_name ?? team.name}
                                    </Link>
                                  )}
                                </span>
                              </span>
                            </td>
                            <td className="px-3 text-right">
                              <span className="inline-flex items-center justify-end gap-2.5">
                                <TickBar
                                  value={r.goals / top}
                                  ticks={12}
                                  size="sm"
                                  delay={120 + Math.min(i, 7) * 30}
                                  label={`${r.goals} goals`}
                                  className="w-[58px]"
                                />
                                <Numeral value={r.goals} size="md" className="min-w-[1.4ch] justify-end" />
                              </span>
                            </td>
                            <td className="px-3 text-right tabular-nums text-mut">{r.penalties ?? '-'}</td>
                            <td className="px-3 text-right tabular-nums text-mut">{r.assists ?? '-'}</td>
                            <td className="pl-3 text-right tabular-nums text-mut">
                              {r.matches_played ?? '-'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </Reveal>
          )
        })}
      </div>

      <p className="mt-10 max-w-[70ch] text-[12.5px] leading-relaxed text-mut">
        Statistics &amp; information - never betting advice. Player data from football-data.org,
        refreshed with the daily pipeline.
      </p>
    </div>
  )
}
