import { notFound } from 'next/navigation'
import { getTournament } from '@/lib/queries'
import { pct } from '@/lib/format'

export const revalidate = 1800

export default async function CompetitionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const t = await getTournament(code)
  if (!t) notFound()

  const maxWin = Math.max(...t.teams.map((x) => x.pWinner), 0.0001)
  const updated = new Date(t.runAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">Tournament · simulated {t.nSims.toLocaleString()}×</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">{t.competition.name}</h1>

      <div className="mt-4 rounded-2xl border border-away/40 bg-away/10 px-4 py-3 text-[13px] leading-relaxed text-ink/90">
        <b>Low confidence — read as a wide-open field, not a prediction.</b> These odds come from a
        Monte Carlo simulation on a model fit to very little tournament history, with neutral-venue
        knockout and random-bracket approximations. We show them for transparency; the spread is the
        point. Updated {updated}.
      </div>

      <div className="mt-7 space-y-1.5">
        <div className="grid grid-cols-[1fr_64px_64px_64px] gap-3 px-3 pb-1 text-[11px] uppercase tracking-wider text-mut">
          <span>Team</span><span className="text-right">Win</span><span className="text-right">Final</span><span className="text-right">Last 32</span>
        </div>
        {t.teams.map((x) => (
          <div key={x.teamId} className="relative grid grid-cols-[1fr_64px_64px_64px] items-center gap-3 overflow-hidden rounded-xl border border-bd bg-bg px-3 py-2.5">
            <span
              aria-hidden
              className="absolute inset-y-0 left-0"
              style={{ width: `${(x.pWinner / maxWin) * 100}%`, background: 'var(--home)', opacity: 0.14 }}
            />
            <span className="relative z-10 truncate text-[15px] font-semibold">{x.name}</span>
            <span className="relative z-10 text-right font-display font-extrabold">{pct(x.pWinner)}</span>
            <span className="relative z-10 text-right text-sm text-mut">{pct(x.pFinal)}</span>
            <span className="relative z-10 text-right text-sm text-mut">{pct(x.pAdvance)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
