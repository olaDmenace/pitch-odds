import type { BracketTie, BracketSlot } from '@/lib/queries'
import { pct } from '@/lib/format'
import Block from './ui/Block'
import Label from './ui/Label'
import TeamLogo from './TeamLogo'

// Projected Round-of-32 bracket: the real template slots, filled with each slot's most likely
// occupant. Read-only server component. The favoured side of each tie (higher title odds) takes
// the signal marker and the lifted row; thirds and undetermined slots fall back to their slot
// label.
export default function BracketView({ ties }: { ties: BracketTie[] }) {
  return (
    <section className="mt-12">
      <h2 className="t-display-sm">Projected Round of 32</h2>
      <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-mut">
        The actual bracket structure - group winners, runners-up and the best third-placed teams in
        their real slots. Each slot shows its <span className="font-bold text-ink">most likely occupant</span>{' '}
        and that team’s title odds; the path is real, the names are projections that firm up as
        the groups finish.
      </p>
      <p className="mt-3 flex items-center gap-2 text-[12.5px] text-mut">
        <i aria-hidden="true" className="block h-1.5 w-1.5 shrink-0 bg-signal" />
        Favoured side of each tie (higher title odds)
      </p>
      <div className="anim-stagger mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {ties.map((tie, i) => (
          <Tie key={i} tie={tie} n={i + 1} i={i} />
        ))}
      </div>
    </section>
  )
}

function Tie({ tie, n, i }: { tie: BracketTie; n: number; i: number }) {
  const aFav = (tie.a.pWinner ?? -1) >= (tie.b.pWinner ?? -1)
  return (
    <Block pad={false} className="p-2" style={{ '--i': i }}>
      <Label className="px-2 pb-1.5 pt-1">Tie {n}</Label>
      <Slot slot={tie.a} fav={aFav} />
      <Slot slot={tie.b} fav={!aFav} />
    </Block>
  )
}

function Slot({ slot, fav }: { slot: BracketSlot; fav: boolean }) {
  return (
    <div className={`flex min-h-11 items-center gap-2 rounded-[10px] px-2 ${fav ? 'bg-surface' : ''}`}>
      <span className="t-label w-7 shrink-0">{slot.label}</span>
      {slot.team && <TeamLogo src={slot.crest} name={slot.team} size={20} />}
      <span className={`min-w-0 flex-1 truncate text-[14px] ${fav ? 'font-bold text-ink' : 'text-mut'}`}>
        {slot.team ?? 'To be decided'}
      </span>
      {fav && (
        <>
          <i aria-hidden="true" className="block h-1.5 w-1.5 shrink-0 bg-signal" />
          <span className="sr-only">favoured,</span>
        </>
      )}
      {slot.pWinner != null && (
        <span
          className={`t-num-sm shrink-0 ${fav ? 'text-signal-ink' : 'text-mut'}`}
          aria-label={`title odds ${pct(slot.pWinner)}`}
        >
          {pct(slot.pWinner)}
        </span>
      )}
    </div>
  )
}
