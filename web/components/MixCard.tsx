import Link from 'next/link'
import type { MixFixtureVM } from '@/lib/fixtures'
import { pct } from '@/lib/format'
import { pctInt } from '@/lib/ticks'
import ProbBar from './ProbBar'
import TeamLogo from './TeamLogo'
import LocalTime from './LocalTime'
import Chip from './ui/Chip'
import Numeral from './ui/Numeral'

// A decision card: one fixture in the Mix. `selected` says whether its pick counts towards the
// combined probability in the slip bar - a selected card takes a 2px ink border and a filled
// square, a card left out (too close to call) keeps a hairline and an empty square. Leave
// `selected` undefined where there is no slip bar and the card shows no marker at all.
export default function MixCard({ f, selected, index = 0 }: { f: MixFixtureVM; selected?: boolean; index?: number }) {
  const tight = f.leanKind === 'tight'
  const leanHome = !tight && f.leanName === f.home
  const leanAway = !tight && f.leanName === f.away
  const marker = <i aria-hidden="true" className="ml-auto block h-1.5 w-1.5 shrink-0 bg-signal" />
  return (
    <Link
      href={`/match/${f.id}`}
      style={{ '--i': index } as React.CSSProperties}
      className={`lift flex flex-col rounded-md border-2 bg-bg p-4 ${selected ? 'border-ink' : 'border-transparent'}`}
    >
      <div className="t-label flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-2">
          {selected != null && (
            <>
              <i
                aria-hidden="true"
                className={`block h-3 w-3 shrink-0 border-2 ${selected ? 'border-ink bg-ink' : 'border-faint'}`}
              />
              <span className="sr-only">{selected ? 'In the combined pick.' : 'Not in the combined pick.'}</span>
            </>
          )}
          <LocalTime iso={f.iso} />
        </span>
        {f.resolved && (
          <Chip variant={f.resolved.hit ? 'hit' : 'miss'} size="sm">
            {f.resolved.hit ? 'Hit' : 'Miss'}
          </Chip>
        )}
      </div>

      <div className="mt-3 flex items-end gap-4">
        <div className="grid min-w-0 flex-1 gap-1.5">
          <div className="t-team flex items-center gap-2">
            <TeamLogo src={f.homeCrest} name={f.home} size={22} />
            <span className="truncate">{f.home}</span>
            {f.resolved && <span className="t-num-sm ml-auto shrink-0">{f.resolved.homeGoals}</span>}
            {!f.resolved && leanHome && marker}
          </div>
          <div className="t-team flex items-center gap-2">
            <TeamLogo src={f.awayCrest} name={f.away} size={22} />
            <span className="truncate">{f.away}</span>
            {f.resolved && <span className="t-num-sm ml-auto shrink-0">{f.resolved.awayGoals}</span>}
            {!f.resolved && leanAway && marker}
          </div>
        </div>
        <div className="max-w-[46%] shrink-0 text-right">
          <div className="t-label">
            {tight ? 'Too close to call' : f.leanKind === 'draw' ? 'Pick: draw' : `Pick: ${f.leanName}`}
          </div>
          <Numeral
            value={pctInt(f.leanP)}
            unit="%"
            size="md"
            countUp
            className={`mt-1 ${tight ? 'text-ink' : 'text-signal'}`}
          />
        </div>
      </div>

      <div className="mt-3">
        <ProbBar home={f.pHome} draw={f.pDraw} away={f.pAway} size="sm" />
        <div className="mt-1.5 flex justify-between text-[11px] font-semibold tabular-nums text-mut">
          <span>H {pct(f.pHome)}</span>
          <span>D {pct(f.pDraw)}</span>
          <span>A {pct(f.pAway)}</span>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-bd pt-3 text-[12.5px] font-medium text-mut">
        <span>
          O2.5 <b className="font-bold tabular-nums">{pct(f.pOver)}</b>
        </span>
        <span>
          BTTS <b className="font-bold tabular-nums">{pct(f.pBtts)}</b>
        </span>
        {f.lowConf && (
          <Chip variant="caution" size="sm">
            Low confidence
          </Chip>
        )}
      </div>
      <p className="mt-2 line-clamp-2 text-[12.5px] leading-snug text-mut">{f.leanWhy}</p>
    </Link>
  )
}
