import type { BookOdds } from '@/lib/queries'
import { pct } from '@/lib/format'
import Label from './ui/Label'
import TickBar from './ui/TickBar'
import MatchProLock from './MatchProLock'

// Pro perk: our calibrated probabilities beside the market's DE-VIGGED read (bookmaker margin
// removed), with the honest footnote our record obligates: when we disagree, the market is
// usually right - this is context for understanding, never a "value" signal.
// Colour: the model is ink, the market is the info colour, and the block carries the info rule.

function devig(h: number, d: number, a: number): [number, number, number] {
  const r = [1 / h, 1 / d, 1 / a]
  const s = r[0] + r[1] + r[2]
  return [r[0] / s, r[1] / s, r[2] / s]
}

export default function ModelVsMarket({
  odds,
  pHome,
  pDraw,
  pAway,
  home,
  away,
  pro,
}: {
  odds: BookOdds[]
  pHome: number
  pDraw: number
  pAway: number
  home: string
  away: string
  pro: boolean
}) {
  const priced = odds.filter((b) => b.x1x2)
  if (priced.length === 0) return null

  if (!pro) {
    return (
      <MatchProLock title="Model vs Market" className="border-l-[3px] border-info">
        See where our probabilities differ from the de-vigged market read.
      </MatchProLock>
    )
  }

  // Average the de-vigged probabilities across priced books (they barely differ).
  let mh = 0, md = 0, ma = 0
  for (const b of priced) {
    const [h, d, a] = devig(b.x1x2!.home, b.x1x2!.draw, b.x1x2!.away)
    mh += h / priced.length
    md += d / priced.length
    ma += a / priced.length
  }
  const rows: [string, number, number][] = [
    [home, pHome, mh],
    ['Draw', pDraw, md],
    [away, pAway, ma],
  ]
  return (
    <section aria-label="Model vs Market" className="rounded-md border-l-[3px] border-info bg-bg p-4 sm:p-5">
      <Label>Model vs Market · Pro</Label>
      {/* Legend in words, so the two bars never rely on colour alone. */}
      <div className="t-body-sm mt-2 flex flex-wrap gap-x-4 gap-y-1 text-mut">
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden="true" className="block h-2.5 w-2.5 rounded-[2px] bg-ink" />
          Our model
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden="true" className="block h-2.5 w-2.5 rounded-[2px] bg-info" />
          Market
        </span>
      </div>
      <div className="mt-3">
        {rows.map(([label, ours, market]) => {
          const delta = (ours - market) * 100
          const gap = `${delta > 0 ? '+' : ''}${delta.toFixed(1)}pp`
          return (
            <div key={label} className="border-t border-bd py-3 first:border-t-0 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="t-team min-w-0 truncate">{label}</span>
                <span
                  className={`shrink-0 text-[12.75px] tabular-nums ${Math.abs(delta) >= 5 ? 'font-bold text-ink' : 'font-medium text-mut'}`}
                >
                  <span className="sr-only">Model minus market: </span>
                  {gap}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5">
                {/* The model bar fills first; the market bar follows 120ms later. */}
                <TickBar value={ours} size="sm" tone="ink" delay={120} label={`Our model, ${label}: ${pct(ours)}`} />
                <span aria-hidden="true" className="t-num-sm w-11 text-right">
                  {pct(ours)}
                </span>
                <TickBar value={market} size="sm" tone="info" delay={240} label={`Market, ${label}: ${pct(market)}`} />
                <span aria-hidden="true" className="t-num-sm w-11 text-right text-mut">
                  {pct(market)}
                </span>
              </div>
            </div>
          )
        })}
      </div>
      <p className="t-body-sm mt-3 text-mut">market = de-vigged average of shown books</p>
      <p className="t-body-sm mt-2 text-mut">
        Honest note: our public record shows the market is usually right when we disagree - treat
        gaps as context on model behaviour, not as value signals. Not betting advice.
      </p>
    </section>
  )
}
