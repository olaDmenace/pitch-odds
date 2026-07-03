import Link from 'next/link'
import type { MixFixtureVM } from '@/lib/fixtures'
import { leanText, pct } from '@/lib/format'
import ProbBar from './ProbBar'
import TeamLogo from './TeamLogo'

export default function MixCard({ f }: { f: MixFixtureVM }) {
  const when = new Date(f.iso)
  return (
    <Link
      href={`/match/${f.id}`}
      className="flex flex-col gap-3 rounded-2xl border border-bd bg-bg p-[18px] transition hover:-translate-y-0.5 hover:border-home/50"
    >
      <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.1em] text-mut">
        <span>{when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
        {f.resolved ? (
          <span
            className={`grid h-5 w-5 place-items-center rounded text-[11px] font-extrabold ${
              f.resolved.hit ? 'bg-home text-on-home' : 'bg-away/20 text-away-ink'
            }`}
          >
            {f.resolved.hit ? '✓' : '✕'}
          </span>
        ) : (
          <span>{when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[15px] font-semibold leading-snug">
        <span className="inline-flex items-center gap-1.5">
          <TeamLogo src={f.homeCrest} name={f.home} /> {f.home}
        </span>
        <span className="text-mut">vs</span>
        <span className="inline-flex items-center gap-1.5 text-away-ink">
          <TeamLogo src={f.awayCrest} name={f.away} /> {f.away}
        </span>
        {f.resolved && (
          <b className="font-display">{f.resolved.homeGoals}–{f.resolved.awayGoals}</b>
        )}
      </div>

      <ProbBar home={f.pHome} draw={f.pDraw} away={f.pAway} size="sm" />

      <div className="flex items-center justify-between text-xs text-mut">
        <span className="font-display text-ink">{leanText(f.leanName, f.leanP, f.leanKind)}</span>
        <span>O2.5 {pct(f.pOver)} · BTTS {pct(f.pBtts)}</span>
      </div>
      <p className="text-[12px] leading-snug text-mut">{f.leanWhy}</p>
      {f.lowConf && (
        <span className="inline-flex w-fit items-center rounded-full border border-away/40 bg-away/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-away-ink">
          low confidence
        </span>
      )}
    </Link>
  )
}
