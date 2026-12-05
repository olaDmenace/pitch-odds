import { pageMeta } from '@/lib/seo'
import type { CSSProperties } from 'react'
import type { Metadata } from 'next'
import { getCalibration, getCalibrationHistory, type ReliabilityBin } from '@/lib/queries'
import ReliabilityChart from '@/components/ReliabilityChart'
import Block from '@/components/ui/Block'
import Label from '@/components/ui/Label'
import Reveal from '@/components/ui/Reveal'

export const revalidate = 3600

export const metadata: Metadata = pageMeta({
  title: 'How accurate are our football predictions? Calibration',
  description:
    'When PitchOdds says 60%, does it happen 60% of the time? Reliability charts and per-competition RPS and Brier scores from a walk-forward backtest that never sees the future.',
  path: '/calibration',
})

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
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Are the probabilities honest?</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Calibration</span>
        </span>
      </h1>
      <p className="t-body-lg anim-rise mt-3 max-w-[62ch] text-mut" style={{ '--delay': '60ms' } as CSSProperties}>
        From a walk-forward backtest (fit on the past, predict the next round, roll forward - never
        peeking at the future). For each predicted-probability bucket, how often did it actually
        happen? Points on the dashed line are perfectly calibrated.
      </p>
      <p
        className="anim-wipe mt-4 max-w-[68ch] rounded-r-[12px] border-l-[3px] border-info bg-bg px-4 py-3.5 text-[13.5px] leading-relaxed text-mut"
        style={{ '--delay': '120ms' } as CSSProperties}
      >
        What we publish today blends this model with bookmaker prices, four parts prices to one
        part model, wherever a price exists for the match - on 2,895 test matches that blend
        forecast better than the model alone. The backtest on this page measures the model on its own; the live record on
        the Results page measures exactly what was published.
      </p>

      {rows.length === 0 ? (
        <Block className="mt-8">
          <div className="t-display-md text-faint" aria-hidden="true">
            00
          </div>
          <p className="mt-2 text-mut">Calibration data is being computed. Check back shortly.</p>
        </Block>
      ) : (
        <>
          <div className="mt-8 grid items-start gap-x-6 gap-y-10 lg:grid-cols-12">
            <Block className="anim-rise lg:col-span-5" style={{ '--delay': '140ms' } as CSSProperties}>
              <Label>Home-win reliability, all competitions</Label>
              <div className="mt-4 flex justify-center">
                <ReliabilityChart bins={overall} />
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] font-medium text-mut">
                <span className="inline-flex items-center gap-2">
                  <i aria-hidden="true" className="block h-[3px] w-5 bg-ink" /> Model
                </span>
                <span className="inline-flex items-center gap-2">
                  <i aria-hidden="true" className="block w-5 border-t border-dashed border-faint" /> Perfectly
                  calibrated
                </span>
                <span>Predicted across, observed up</span>
              </div>
            </Block>

            <div className="min-w-0 lg:col-span-7">
              <h2 className="t-display-md">Per-competition metrics</h2>
              <p className="mt-3 max-w-[68ch] text-[13px] leading-relaxed text-mut">
                RPS is the primary 1X2 metric, Brier the metric for the Over/Under 2.5 and BTTS markets
                (lower is better for all). Figures shown <b className="text-ink">in ink</b> beat the
                naive base-rate on that market - the bar our Phase&nbsp;2 gate holds the model to.{' '}
                <i aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 bg-ink" />A filled square
                marks a competition where the model beats both naive baselines on RPS.
                {hasMarket && (
                  <>
                    {' '}
                    <b className="text-ink">Market</b> is the bookmaker’s own de-vigged price
                    scored on the same held-out matches - the honest yardstick. We expect to sit near
                    it, not above it, and we publish the comparison either way.
                  </>
                )}
              </p>
              <div className="no-scrollbar mt-4 overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-[13.5px]">
                  <thead>
                    <tr className="border-b border-bd">
                      <th className="t-label py-2.5 text-left">Competition</th>
                      <th className="t-label px-2 py-2.5 text-right">n</th>
                      <th className="t-label px-2 py-2.5 text-right">RPS</th>
                      <th className="t-label px-2 py-2.5 text-right">Base</th>
                      {hasMarket && (
                        <th className="t-label border-l-[3px] border-l-info px-2 py-2.5 text-right">Market</th>
                      )}
                      <th className="t-label px-2 py-2.5 text-right">Brier O/U</th>
                      <th className="t-label py-2.5 pl-2 text-right">Brier BTTS</th>
                    </tr>
                  </thead>
                  <tbody className="anim-stagger-rows">
                    {rows.map((r, i) => {
                      const beatsBase = r.modelRps < r.baseRps
                      const beatsBoth = beatsBase && r.modelRps < r.homeRps
                      return (
                        <tr key={r.competitionId} className="border-b border-bd" style={{ '--i': i } as CSSProperties}>
                          <td className="py-3 font-bold">
                            <span className="inline-flex items-center gap-2.5">
                              <i
                                aria-hidden="true"
                                className={`block h-2.5 w-2.5 shrink-0 ${beatsBoth ? 'bg-ink' : ''}`}
                              />
                              {r.competitionName}
                              {beatsBoth && <span className="sr-only">(beats both baselines)</span>}
                            </span>
                          </td>
                          <td className="px-2 py-3 text-right tabular-nums text-mut">{r.nTest}</td>
                          <td className={`t-num-sm px-2 py-3 text-right ${beatsBase ? 'text-ink' : 'text-mut'}`}>
                            {f3(r.modelRps)}
                            {beatsBase && <span className="sr-only"> (beats base)</span>}
                          </td>
                          <td className="px-2 py-3 text-right tabular-nums text-mut">{f3(r.baseRps)}</td>
                          {hasMarket && (
                            <td className="border-l-[3px] border-l-info px-2 py-3 text-right tabular-nums text-mut">
                              {r.marketRps != null ? f3(r.marketRps) : '-'}
                            </td>
                          )}
                          <td
                            className={`px-2 py-3 text-right tabular-nums ${
                              r.brierOver25 < r.baseBrierOver25 ? 'font-bold text-ink' : 'text-mut'
                            }`}
                          >
                            {f3(r.brierOver25)}
                          </td>
                          <td
                            className={`py-3 pl-2 text-right tabular-nums ${
                              r.brierBtts < r.baseBrierBtts ? 'font-bold text-ink' : 'text-mut'
                            }`}
                          >
                            {f3(r.brierBtts)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {history.length >= 2 && (
            <Reveal className="mt-12">
              <h2 className="t-display-md">Recent backtests</h2>
              <p className="mt-3 max-w-[68ch] text-[13px] leading-relaxed text-mut">
                Each weekly walk-forward, aggregated across competitions (matches-weighted RPS vs the
                base rate). This grows into a calibration-over-time record as more runs accrue.
              </p>
              <div className="no-scrollbar mt-4 overflow-x-auto">
                <table className="w-full min-w-[360px] max-w-[720px] border-collapse text-[13.5px]">
                  <thead>
                    <tr className="border-b border-bd">
                      <th className="t-label py-2.5 text-left">Backtest run</th>
                      <th className="t-label px-2 py-2.5 text-right">Matches</th>
                      <th className="t-label px-2 py-2.5 text-right">RPS</th>
                      <th className="t-label py-2.5 pl-2 text-right">Base</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.date} className="border-b border-bd">
                        <td className="py-3 font-bold tabular-nums">{h.date}</td>
                        <td className="px-2 py-3 text-right tabular-nums text-mut">{h.nTest.toLocaleString()}</td>
                        <td className={`t-num-sm px-2 py-3 text-right ${h.modelRps < h.baseRps ? 'text-ink' : 'text-mut'}`}>
                          {f3(h.modelRps)}
                          {h.modelRps < h.baseRps && <span className="sr-only"> (beats base)</span>}
                        </td>
                        <td className="py-3 pl-2 text-right tabular-nums text-mut">{f3(h.baseRps)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Reveal>
          )}
        </>
      )}
    </div>
  )
}
