import type { BookOdds } from '@/lib/queries'
import Label from './ui/Label'

// What the books are paying, shown as CONTEXT next to our probabilities - never linked to a
// bookmaker, never framed as value. Where the books disagree on an outcome, the highest
// decimal price in that column is highlighted as the best price: a plain fact about the
// snapshot shown, not a recommendation. One legend explains the highlight, so the table stays
// a table of numbers. Odds are information about the market, in the info colour.

const BOOK_LABEL: Record<string, string> = {
  sportybet: 'SportyBet',
  bet9ja: 'Bet9ja',
  '1xbet': '1xBet',
  B365: 'Bet365',
  PS: 'Pinnacle',
}

const f2 = (n: number) => n.toFixed(2)

const COLS = [
  { key: 'home', head: '1', name: 'Home win', get: (b: BookOdds) => b.x1x2?.home },
  { key: 'draw', head: 'X', name: 'Draw', get: (b: BookOdds) => b.x1x2?.draw },
  { key: 'away', head: '2', name: 'Away win', get: (b: BookOdds) => b.x1x2?.away },
  { key: 'over', head: 'O2.5', name: 'Over 2.5', get: (b: BookOdds) => b.ou25?.over },
  { key: 'under', head: 'U2.5', name: 'Under 2.5', get: (b: BookOdds) => b.ou25?.under },
] as const

export default function BookmakerOdds({ odds }: { odds: BookOdds[] }) {
  if (odds.length === 0) return null

  // Highest price per column, only where the books actually differ on that outcome. Compared
  // at the two decimals shown, so prices that read the same are both marked, and a column
  // where every book reads the same is left unmarked (there is nothing to choose between).
  const best = COLS.map((c) => {
    const prices = odds.map((b) => c.get(b)).filter((v): v is number => v != null).map(f2)
    if (new Set(prices).size < 2) return null
    return f2(Math.max(...prices.map(Number)))
  })
  const anyBest = best.some((b) => b != null)

  return (
    <section aria-label="What the books are paying" className="rounded-md bg-bg p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <Label className="flex items-center gap-2">
          <i aria-hidden="true" className="block h-2 w-2 rounded-[2px] bg-info" />
          What the books are paying
        </Label>
        <Label>decimal odds · pre-kickoff snapshot</Label>
      </div>
      <div className="no-scrollbar mt-3 overflow-x-auto">
        <table className="w-full min-w-[460px] border-collapse text-[13.5px]">
          <thead>
            <tr className="border-b border-bd">
              <th scope="col" className="t-label py-2 text-left">Book</th>
              {COLS.map((c) => (
                <th key={c.key} scope="col" className="t-label py-2 pl-2 text-right">
                  <abbr title={c.name} className="no-underline">{c.head}</abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {odds.map((b) => (
              <tr key={b.bookmaker} className="border-b border-bd last:border-b-0">
                <th scope="row" className="t-team py-2.5 text-left align-top">
                  {BOOK_LABEL[b.bookmaker] ?? b.bookmaker}
                </th>
                {COLS.map((c, i) => {
                  const v = c.get(b)
                  const isBest = v != null && best[i] === f2(v)
                  return (
                    <td key={c.key} className="py-2.5 pl-2 text-right align-top tabular-nums">
                      {isBest ? (
                        <span className="-mr-1.5 inline-block rounded-[6px] bg-info px-1.5 py-0.5 font-bold text-on-info">
                          {f2(v)}
                          <span className="sr-only"> (best price)</span>
                        </span>
                      ) : (
                        <span className={v != null ? 'text-ink' : 'text-faint'}>{v != null ? f2(v) : '-'}</span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {anyBest && (
        <p className="mt-3 flex items-center gap-2 text-[12.5px] text-mut">
          <i aria-hidden="true" className="block h-3 w-5 rounded-[4px] bg-info" />
          Best price for that outcome in this snapshot
        </p>
      )}
      <p className="t-body-sm mt-2 text-mut">
        Market context only - compare with our probabilities above. Odds move; these are snapshots,
        not live prices. Not betting advice.
      </p>
    </section>
  )
}
