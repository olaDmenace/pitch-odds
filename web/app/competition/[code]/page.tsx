import { notFound } from 'next/navigation'
import { getTournament } from '@/lib/queries'
import { pct } from '@/lib/format'
import BracketView from '@/components/BracketView'
import TeamLogo from '@/components/TeamLogo'

export const revalidate = 1800

export default async function CompetitionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const t = await getTournament(code)
  if (!t) notFound()

  const updated = new Date(t.runAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">
        Tournament · simulated {t.nSims.toLocaleString()}×
      </div>
      <h1 className="mt-2 flex items-center gap-3 font-display text-[34px] font-extrabold tracking-tight">
        <TeamLogo src={t.competition.emblem_url} name={t.competition.name} size={36} />
        {t.competition.name}
      </h1>

      <div className="mt-4 rounded-2xl border border-away/40 bg-away/10 px-4 py-3 text-[13px] leading-relaxed text-ink/90">
        <b>Low confidence — read as a wide-open field, not a prediction.</b> These odds come from a
        Monte Carlo simulation on a model fit to very little tournament history, with neutral-venue
        knockout approximations
        {t.bracket
          ? ' (the knockout bracket follows the real tournament structure)'
          : ' and a random-bracket approximation'}
        . We show them for transparency; the spread is the point. Updated {updated}.
      </div>

      {t.bracket && <BracketView ties={t.bracket} />}

      <h2 className="mt-9 font-display text-lg font-bold">Every team&apos;s odds</h2>
      <div className="no-scrollbar mt-3 overflow-x-auto">
      <table className="w-full min-w-[440px] border-collapse text-[15px]">
        <thead>
          <tr className="border-b border-bd text-[11px] uppercase tracking-wider text-mut">
            <th className="py-2 pr-2 text-left font-medium">#</th>
            <th className="py-2 text-left font-medium">Team</th>
            <th className="py-2 px-3 text-right font-medium">Win</th>
            <th className="py-2 px-3 text-right font-medium">Final</th>
            <th className="py-2 pl-3 text-right font-medium">Last 32</th>
          </tr>
        </thead>
        <tbody>
          {t.teams.map((x, i) => (
            <tr key={x.teamId} className="border-b border-bd/60">
              <td className="py-2.5 pr-2 tabular-nums text-mut">{i + 1}</td>
              <td className="py-2.5 font-semibold">
                <span className="inline-flex items-center gap-2">
                  <TeamLogo src={x.crest} name={x.name} /> {x.name}
                </span>
              </td>
              <td className="py-2.5 px-3 text-right font-display font-extrabold tabular-nums">{pct(x.pWinner)}</td>
              <td className="py-2.5 px-3 text-right tabular-nums text-mut">{pct(x.pFinal)}</td>
              <td className="py-2.5 pl-3 text-right tabular-nums text-mut">{pct(x.pAdvance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  )
}
