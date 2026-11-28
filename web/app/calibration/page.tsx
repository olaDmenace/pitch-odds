import type { Metadata } from 'next'
import { getCalibration, getCalibrationHistory, type ReliabilityBin } from '@/lib/queries'
import ReliabilityChart from '@/components/ReliabilityChart'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Calibration',
  description:
    'Reliability diagrams and per-competition RPS/Brier from a walk-forward backtest. When we say 60%, how often does it actually happen?',
}

function aggregate(rows: { reliability: ReliabilityBin[] }[]): ReliabilityBin[] {
  const byBin = new Map<number, { mp: number; ob: number; c: number }>()
  for (const r of rows) {
    for (const b of r.reliability) {
      const k = Math.round(b.bin_lo * 100)
      const e = byBin.get(k) ?? { mp: 0, ob: 0, c: 0 }
      e.mp += b.mean_predicted * b.count
      e.ob += b.observed * b.count
      e.c += b.count
      byBin.set(k, e)
    }
  }
  return [...byBin.entries()]
    .map(([k, e]) => ({
      bin_lo: k / 100,
      bin_hi: k / 100 + 0.1,
      mean_predicted: e.mp / e.c,
      observed: e.ob / e.c,
      count: e.c,
    }))
    .sort((a, b) => a.bin_lo - b.bin_lo)
}

const f3 = (n: number) => n.toFixed(3)

export default async function CalibrationPage() {
  const [rows, history] = await Promise.all([getCalibration(), getCalibrationHistory()])
  const overall = aggregate(rows)
  const hasMarket = rows.some((r) => r.marketRps != null)

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">Are the probabilities honest?</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">Calibration</h1>
      <p className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-mut">
        From a walk-forward backtest (fit on the past, predict the next round, roll forward — never
        peeking at the future). For each predicted-probability bucket, how often did it actually
        happen? Points on the dashed line are perfectly calibrated.
      </p>
      <p className="mt-3 max-w-[60ch] border-l-[3px] border-info pl-3 text-[13.5px] leading-relaxed text-mut">
        What we publish today blends this model with bookmaker prices, half and half, wherever a
        price exists for the match - on 2,895 test matches that blend forecast better than the
        model alone. The backtest on this page measures the model on its own; the live record on
        the Results page measures exactly what was published.
      </p>

      {rows.length === 0 ? (
        <p className="mt-8 text-mut">Calibration data is being computed. Check back shortly.</p>
      ) : (
        <>
          <div className="mt-7 flex flex-col items-center gap-2 rounded-2xl border border-bd bg-bg p-6">
            <ReliabilityChart bins={overall} />
            <p className="text-center text-xs text-mut">
              Home-win reliability, all competitions · predicted → / observed ↑
            </p>
          </div>

          <h2 className="mt-9 font-display text-lg font-bold">Per-competition metrics</h2>
          <p className="mt-1 max-w-[60ch] text-[13px] text-mut">
            RPS is the primary 1X2 metric, Brier the metric for the Over/Under 2.5 and BTTS markets
            (lower is better for all). Figures shown <span className="text-home">in green</span> beat
            the naive base-rate on that market — the bar our Phase&nbsp;2 gate holds the model to.
            {hasMarket && (
              <>
                {' '}<b className="text-ink">Market</b> is the bookmaker&apos;s own de-vigged price
                scored on the same held-out matches — the honest yardstick. We expect to sit near
                it, not above it, and we publish the comparison either way.
              </>
            )}
          </p>
          <div className="no-scrollbar mt-4 overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-[14px]">
            <thead>
              <tr className="border-b border-bd text-[11px] uppercase tracking-wider text-mut">
                <th className="py-2 text-left font-medium">Competition</th>
                <th className="py-2 px-2 text-right font-medium">n</th>
                <th className="py-2 px-2 text-right font-medium">RPS</th>
                <th className="py-2 px-2 text-right font-medium">Base</th>
                {hasMarket && <th className="py-2 px-2 text-right font-medium">Market</th>}
                <th className="py-2 px-2 text-right font-medium">Brier O/U</th>
                <th className="py-2 pl-2 text-right font-medium">Brier BTTS</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.competitionId} className="border-b border-bd/60">
                  <td className="py-2.5 font-semibold">{r.competitionName}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-mut">{r.nTest}</td>
                  <td className={`py-2.5 px-2 text-right font-display font-bold tabular-nums ${r.modelRps < r.baseRps ? 'text-home' : ''}`}>{f3(r.modelRps)}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-mut">{f3(r.baseRps)}</td>
                  {hasMarket && (
                    <td className="py-2.5 px-2 text-right tabular-nums text-mut">
                      {r.marketRps != null ? f3(r.marketRps) : '—'}
                    </td>
                  )}
                  <td className={`py-2.5 px-2 text-right tabular-nums ${r.brierOver25 < r.baseBrierOver25 ? 'font-semibold text-home' : 'text-mut'}`}>{f3(r.brierOver25)}</td>
                  <td className={`py-2.5 pl-2 text-right tabular-nums ${r.brierBtts < r.baseBrierBtts ? 'font-semibold text-home' : 'text-mut'}`}>{f3(r.brierBtts)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          {history.length >= 2 && (
            <>
              <h2 className="mt-9 font-display text-lg font-bold">Recent backtests</h2>
              <p className="mt-1 max-w-[60ch] text-[13px] text-mut">
                Each weekly walk-forward, aggregated across competitions (matches-weighted RPS vs the
                base rate). This grows into a calibration-over-time record as more runs accrue.
              </p>
              <div className="no-scrollbar mt-4 overflow-x-auto">
                <table className="w-full min-w-[360px] border-collapse text-[14px]">
                  <thead>
                    <tr className="border-b border-bd text-[11px] uppercase tracking-wider text-mut">
                      <th className="py-2 text-left font-medium">Backtest run</th>
                      <th className="py-2 px-2 text-right font-medium">matches</th>
                      <th className="py-2 px-2 text-right font-medium">RPS</th>
                      <th className="py-2 pl-2 text-right font-medium">base</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.date} className="border-b border-bd/60">
                        <td className="py-2.5 font-semibold tabular-nums">{h.date}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-mut">{h.nTest.toLocaleString()}</td>
                        <td className={`py-2.5 px-2 text-right font-display font-bold tabular-nums ${h.modelRps < h.baseRps ? 'text-home' : ''}`}>{f3(h.modelRps)}</td>
                        <td className="py-2.5 pl-2 text-right tabular-nums text-mut">{f3(h.baseRps)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
