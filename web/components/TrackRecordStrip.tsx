import Link from 'next/link'
import { getCalibration, getLiveTrackRecord } from '@/lib/queries'

const f3 = (n: number) => n.toFixed(3)

// A compact, honest track-record teaser for the homepage. Leads with the leak-free backtest
// (thousands of matches — the robust evidence) and mentions the live tally modestly. Links to the
// full /results and /calibration pages. Renders nothing until there's backtest data to show.
export default async function TrackRecordStrip() {
  const [rows, track] = await Promise.all([getCalibration(), getLiveTrackRecord()])
  if (rows.length === 0) return null

  const totalN = rows.reduce((s, r) => s + r.nTest, 0)
  const wRps = totalN ? rows.reduce((s, r) => s + r.modelRps * r.nTest, 0) / totalN : 0
  const wBase = totalN ? rows.reduce((s, r) => s + r.baseRps * r.nTest, 0) / totalN : 0
  const beatsBoth = rows.filter((r) => r.modelRps < r.baseRps && r.modelRps < r.homeRps).length

  return (
    <Link
      href="/results"
      className="mt-6 block rounded-2xl border border-bd bg-bg p-4 transition hover:border-home/50 sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] uppercase tracking-[0.18em] text-mut">Honest track record</span>
        <span className="text-[12px] text-home">Results · Calibration →</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <Stat n={totalN.toLocaleString()} k="matches backtested" />
        <Stat n={f3(wRps)} k={`RPS · base ${f3(wBase)}`} good />
        <Stat n={`${beatsBoth}/${rows.length}`} k="beat both baselines" />
      </div>
      <p className="mt-3 text-[12.5px] leading-relaxed text-mut">
        Walk-forward backtest — fit on the past, predict the next round, never peeking ahead.
        {track.n > 0 ? ` ${track.n.toLocaleString()} live prediction${track.n === 1 ? '' : 's'} scored so far.` : ''}{' '}
        We sit near the market, not above it — and we say so.
      </p>
    </Link>
  )
}

function Stat({ n, k, good }: { n: string; k: string; good?: boolean }) {
  return (
    <div>
      <div className={`font-display text-[clamp(18px,5vw,24px)] font-extrabold tabular-nums ${good ? 'text-home' : ''}`}>
        {n}
      </div>
      <div className="mt-0.5 text-[11px] text-mut">{k}</div>
    </div>
  )
}
