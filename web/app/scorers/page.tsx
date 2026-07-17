import type { Metadata } from 'next'
import Link from 'next/link'
import { getCompetitions, getTeams, getTopScorers } from '@/lib/queries'
import TeamLogo from '@/components/TeamLogo'

export const revalidate = 1800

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
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">Golden boot</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">Top scorers</h1>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-mut">
        The scoring races in every competition we cover, straight from the official data —
        refreshed daily. Off-season leagues show the season just finished.
      </p>

      {sections.map(({ comp, rows }) => (
        <section key={comp!.id} className="mt-10">
          <h2 className="flex items-baseline gap-2 font-display text-lg font-bold">
            <TeamLogo src={comp!.emblem_url} name={comp!.name} size={20} />
            {comp!.name}
            <span className="text-[13px] font-normal text-mut">
              {seasonLabel(rows[0].season_year, comp!.code)}
            </span>
          </h2>
          <div className="no-scrollbar mt-3 overflow-x-auto">
            <table className="w-full min-w-[430px] border-collapse text-[15px]">
              <thead>
                <tr className="border-b border-bd text-[11px] uppercase tracking-wider text-mut">
                  <th className="py-2 pr-2 text-left font-medium">#</th>
                  <th className="py-2 text-left font-medium">Player</th>
                  <th className="py-2 px-3 text-right font-medium">Goals</th>
                  <th className="py-2 px-3 text-right font-medium">Pens</th>
                  <th className="py-2 px-3 text-right font-medium">Assists</th>
                  <th className="py-2 pl-3 text-right font-medium">Apps</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const team = r.team_id ? teams.get(r.team_id) : undefined
                  return (
                    <tr key={r.player_name} className="border-b border-bd/60">
                      <td className="py-2.5 pr-2 tabular-nums text-mut">{i + 1}</td>
                      <td className="py-2.5">
                        <span className="inline-flex min-w-0 items-center gap-2">
                          <TeamLogo src={team?.crest_url ?? null} name={team?.name ?? ''} />
                          <span className="truncate font-semibold">{r.player_name}</span>
                          {team && (
                            <Link
                              href={`/team/${team.id}`}
                              className="hidden truncate text-[13px] text-mut transition hover:text-home sm:inline"
                            >
                              {team.short_name ?? team.name}
                            </Link>
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-display font-extrabold tabular-nums">
                        {r.goals}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-mut">
                        {r.penalties ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-mut">
                        {r.assists ?? '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-right tabular-nums text-mut">
                        {r.matches_played ?? '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <p className="mt-10 text-[13px] leading-relaxed text-mut">
        Statistics &amp; information — never betting advice. Player data from football-data.org,
        refreshed with the daily pipeline.
      </p>
    </div>
  )
}
