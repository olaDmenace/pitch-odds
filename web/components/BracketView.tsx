import type { BracketTie, BracketSlot } from '@/lib/queries'
import { pct } from '@/lib/format'
import TeamLogo from './TeamLogo'

// Projected Round-of-32 bracket: the real template slots, filled with each slot's most likely
// occupant. Read-only server component. The favoured side of each tie (higher title odds) is
// accented; thirds and undetermined slots fall back to their slot label.
export default function BracketView({ ties }: { ties: BracketTie[] }) {
  return (
    <section className="mt-9">
      <h2 className="font-display text-lg font-bold">Projected Round of 32</h2>
      <p className="mt-1 max-w-[60ch] text-[13px] leading-relaxed text-mut">
        The actual bracket structure — group winners, runners-up and the best third-placed teams in
        their real slots. Each slot shows its <span className="text-ink">most likely occupant</span> and
        that team&apos;s title odds; the path is real, the names are projections that firm up as the
        groups finish.
      </p>
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {ties.map((tie, i) => (
          <Tie key={i} tie={tie} n={i + 1} />
        ))}
      </div>
    </section>
  )
}

function Tie({ tie, n }: { tie: BracketTie; n: number }) {
  const aFav = (tie.a.pWinner ?? -1) >= (tie.b.pWinner ?? -1)
  return (
    <div className="overflow-hidden rounded-xl border border-bd bg-bg">
      <div className="flex items-center justify-between border-b border-bd/60 px-3 py-1">
        <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mut">Tie {n}</span>
      </div>
      <Slot slot={tie.a} fav={aFav} />
      <div className="h-px bg-bd/60" />
      <Slot slot={tie.b} fav={!aFav} />
    </div>
  )
}

function Slot({ slot, fav }: { slot: BracketSlot; fav: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 px-3 py-2.5 ${fav ? 'bg-home/10' : ''}`}>
      <span className="w-7 shrink-0 rounded bg-surface py-0.5 text-center font-display text-[11px] font-bold tabular-nums text-mut">
        {slot.label}
      </span>
      {slot.team && <TeamLogo src={slot.crest} name={slot.team} size={18} />}
      <span className={`flex-1 truncate text-[14px] ${fav ? 'font-bold text-ink' : 'text-mut'}`}>
        {slot.team ?? 'To be decided'}
      </span>
      {slot.pWinner != null && (
        <span className={`font-display text-[12px] tabular-nums ${fav ? 'text-home' : 'text-mut'}`}>
          {pct(slot.pWinner)}
        </span>
      )}
    </div>
  )
}
