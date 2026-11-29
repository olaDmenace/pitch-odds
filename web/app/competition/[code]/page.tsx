import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import JsonLd from '@/components/JsonLd'
import { breadcrumbLd, pageMeta } from '@/lib/seo'
import { getTournament } from '@/lib/queries'
import { pct } from '@/lib/format'
import { pctInt } from '@/lib/ticks'
import BracketView from '@/components/BracketView'
import TeamLogo from '@/components/TeamLogo'
import Block from '@/components/ui/Block'
import Chip from '@/components/ui/Chip'
import Label from '@/components/ui/Label'
import Numeral from '@/components/ui/Numeral'
import Reveal from '@/components/ui/Reveal'
import TickBar from '@/components/ui/TickBar'

export const revalidate = 3600

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params
  const path = `/competition/${code}`
  const t = await getTournament(code)
  if (!t) return pageMeta({ title: 'Competition not found', description: 'That competition does not exist.', path, index: false })
  const fav = t.teams[0]
  const lead = fav ? ` ${fav.name} lead the field at ${pct(fav.pWinner)}.` : ''
  return pageMeta({
    title: `${t.competition.name} winner odds: every team's chances`,
    description: `Who will win the ${t.competition.name}? Title, final and knockout-stage chances for every team from ${t.nSims.toLocaleString('en-GB')} simulations.${lead} Low confidence by design: read it as a wide-open field.`,
    path,
  })
}

export default async function CompetitionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const t = await getTournament(code)
  if (!t) notFound()

  const updated = new Date(t.runAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  // Bars are drawn relative to the favourite so a wide-open field still reads; the numeral and
  // the aria-label always carry the real probability.
  const top = Math.max(...t.teams.map((x) => x.pWinner), 0) || 1

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <JsonLd data={breadcrumbLd([['Fixtures', '/'], [t.competition.name, `/competition/${code}`]])} />
      <Label>Tournament · simulated {t.nSims.toLocaleString()} times</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>
            <span className="flex items-center gap-3">
              <TeamLogo src={t.competition.emblem_url} name={t.competition.name} size={44} />
              {t.competition.name}
            </span>
          </span>
        </span>
      </h1>

      <Block className="anim-rise mt-6 max-w-[820px]" style={{ '--delay': '60ms' }}>
        <Chip variant="caution">Low confidence</Chip>
        <p className="mt-3 text-[14px] leading-relaxed text-ink">
          <b>Low confidence - read as a wide-open field, not a prediction.</b> These odds come from a
          Monte Carlo simulation on a model fit to very little tournament history, with neutral-venue
          knockout approximations
          {t.bracket
            ? ' (the knockout bracket follows the real tournament structure)'
            : ' and a random-bracket approximation'}
          . We show them for transparency; the spread is the point. Updated {updated}.
        </p>
      </Block>

      {t.bracket && <BracketView ties={t.bracket} />}

      <h2 className="t-display-sm mt-12">Every team’s odds</h2>
      <p className="mt-2 text-[12.5px] text-mut">
        Title-odds bars are drawn relative to the favourite; the number beside each bar is the real
        probability.
      </p>
      <Reveal>
        <div className="no-scrollbar mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse">
            <thead>
              <tr className="border-b border-bd">
                <th className="t-label py-2 pr-2 text-left">#</th>
                <th className="t-label py-2 text-left">Team</th>
                <th className="t-label px-3 py-2 text-right">Win the title</th>
                <th className="t-label px-3 py-2 text-right">Final</th>
                <th className="t-label py-2 pl-3 text-right">Last 32</th>
              </tr>
            </thead>
            <tbody>
              {t.teams.map((x, i) => (
                <tr key={x.teamId} className="h-14 border-b border-bd">
                  <td className="t-num-sm pr-2 text-mut">{i + 1}</td>
                  <td>
                    <span className="flex items-center gap-2">
                      <TeamLogo src={x.crest} name={x.name} size={22} />
                      <span className="t-team">{x.name}</span>
                      {i === 0 && (
                        <>
                          <i aria-hidden="true" className="block h-1.5 w-1.5 shrink-0 bg-signal" />
                          <span className="sr-only">favourite</span>
                        </>
                      )}
                    </span>
                  </td>
                  <td className="px-3">
                    <span className="flex items-center justify-end gap-3">
                      <TickBar
                        value={x.pWinner / top}
                        ticks={20}
                        size="sm"
                        tone={i === 0 ? 'signal' : 'ink'}
                        delay={120 + Math.min(i, 7) * 30}
                        label={`${x.name} to win the title, ${pct(x.pWinner)}`}
                        className="w-[98px] shrink-0"
                      />
                      <Numeral
                        value={pctInt(x.pWinner)}
                        unit="%"
                        size="md"
                        className={`min-w-[2.6ch] justify-end ${i === 0 ? 'text-signal' : ''}`}
                      />
                    </span>
                  </td>
                  <td className="px-3 text-right tabular-nums text-mut">{pct(x.pFinal)}</td>
                  <td className="pl-3 text-right tabular-nums text-mut">{pct(x.pAdvance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>
    </div>
  )
}
