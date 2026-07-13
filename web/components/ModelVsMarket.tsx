import Link from 'next/link'
import type { BookOdds } from '@/lib/queries'
import { pct } from '@/lib/format'

// Pro perk: our calibrated probabilities beside the market's DE-VIGGED read (bookmaker margin
// removed), with the honest footnote our record obligates: when we disagree, the market is
// usually right — this is context for understanding, never a "value" signal.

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
      <p className="mt-3 rounded-xl border border-bd bg-surface px-3.5 py-2.5 text-[13px] text-mut">
        <b className="text-ink">Model vs Market</b> — see where our probabilities differ from the
        de-vigged market read.{' '}
        <Link href="/account" className="text-home">Go Pro →</Link>
      </p>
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
    <div className="mt-3 rounded-2xl border border-bd bg-surface px-4 py-3.5">
      <div className="flex items-baseline justify-between">
        <div className="text-[11px] uppercase tracking-wider text-mut">Model vs Market · Pro</div>
        <div className="text-[11px] text-mut">market = de-vigged average of shown books</div>
      </div>
      <div className="no-scrollbar mt-2 overflow-x-auto">
        <table className="w-full min-w-[340px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-bd text-[11px] uppercase tracking-wider text-mut">
              <th className="py-1.5 text-left font-medium">Outcome</th>
              <th className="py-1.5 px-2 text-right font-medium">Our model</th>
              <th className="py-1.5 px-2 text-right font-medium">Market</th>
              <th className="py-1.5 pl-2 text-right font-medium">Δ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, ours, market]) => {
              const delta = (ours - market) * 100
              return (
                <tr key={label} className="border-b border-bd/60 last:border-b-0">
                  <td className="py-2 font-semibold">{label}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{pct(ours)}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-mut">{pct(market)}</td>
                  <td className={`py-2 pl-2 text-right tabular-nums ${Math.abs(delta) >= 5 ? 'font-semibold' : 'text-mut'}`}>
                    {delta > 0 ? '+' : ''}{delta.toFixed(1)}pp
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-mut">
        Honest note: our public record shows the market is usually right when we disagree — treat
        gaps as context on model behaviour, not as value signals. Not betting advice.
      </p>
    </div>
  )
}
