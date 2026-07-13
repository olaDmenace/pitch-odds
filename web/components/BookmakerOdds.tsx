import type { BookOdds } from '@/lib/queries'

// What the books are paying, shown as CONTEXT next to our probabilities — never ranked "best
// price", never linked to a bookmaker, never framed as value. The honesty contract extends here:
// odds are information about the market, not an invitation to bet.

const BOOK_LABEL: Record<string, string> = {
  sportybet: 'SportyBet',
  bet9ja: 'Bet9ja',
  '1xbet': '1xBet',
  B365: 'Bet365',
  PS: 'Pinnacle',
}

const f2 = (n: number) => n.toFixed(2)

export default function BookmakerOdds({ odds }: { odds: BookOdds[] }) {
  if (odds.length === 0) return null
  return (
    <div className="mt-4 rounded-2xl border border-bd bg-surface px-4 py-3.5">
      <div className="flex items-baseline justify-between">
        <div className="text-[11px] uppercase tracking-wider text-mut">
          What the books are paying
        </div>
        <div className="text-[11px] text-mut">decimal odds · pre-kickoff snapshot</div>
      </div>
      <div className="no-scrollbar mt-2 overflow-x-auto">
        <table className="w-full min-w-[380px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-bd text-[11px] uppercase tracking-wider text-mut">
              <th className="py-1.5 text-left font-medium">Book</th>
              <th className="py-1.5 px-2 text-right font-medium">1</th>
              <th className="py-1.5 px-2 text-right font-medium">X</th>
              <th className="py-1.5 px-2 text-right font-medium">2</th>
              <th className="py-1.5 px-2 text-right font-medium">O2.5</th>
              <th className="py-1.5 pl-2 text-right font-medium">U2.5</th>
            </tr>
          </thead>
          <tbody>
            {odds.map((b) => (
              <tr key={b.bookmaker} className="border-b border-bd/60 last:border-b-0">
                <td className="py-2 font-semibold">{BOOK_LABEL[b.bookmaker] ?? b.bookmaker}</td>
                <td className="py-2 px-2 text-right tabular-nums">{b.x1x2 ? f2(b.x1x2.home) : '—'}</td>
                <td className="py-2 px-2 text-right tabular-nums">{b.x1x2 ? f2(b.x1x2.draw) : '—'}</td>
                <td className="py-2 px-2 text-right tabular-nums">{b.x1x2 ? f2(b.x1x2.away) : '—'}</td>
                <td className="py-2 px-2 text-right tabular-nums">{b.ou25 ? f2(b.ou25.over) : '—'}</td>
                <td className="py-2 pl-2 text-right tabular-nums">{b.ou25 ? f2(b.ou25.under) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-mut">
        Market context only — compare with our probabilities above. Odds move; these are snapshots,
        not live prices. Not betting advice.
      </p>
    </div>
  )
}
