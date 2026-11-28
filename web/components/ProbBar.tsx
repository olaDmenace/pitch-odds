import { lean1x2, pct } from '@/lib/format'
import { pctInt } from '@/lib/ticks'
import Numeral from './ui/Numeral'
import TickBar, { TickRuns } from './ui/TickBar'

// The 1X2 read. Order is always Home, Draw, Away, each labelled. The model's lean takes the
// signal colour; a "too close to call" match gets no orange at all.
//   sm: a 30-tick bar in three runs (fixture cards).
//   lg: three blocks, each with its numeral and a 20-tick bar (match page).
export default function ProbBar({
  home,
  draw,
  away,
  size = 'lg',
}: {
  home: number
  draw: number
  away: number
  size?: 'lg' | 'sm'
}) {
  const lean = lean1x2(home, draw, away)
  const leanIdx = lean.kind === 'tight' ? null : (['home', 'draw', 'away'].indexOf(lean.side) as 0 | 1 | 2)
  const label = `Home win ${pct(home)}, draw ${pct(draw)}, away win ${pct(away)}`

  if (size === 'sm') {
    return <TickRuns parts={[home, draw, away]} lean={leanIdx} label={label} />
  }

  const cells: [string, number][] = [
    ['Home win', home],
    ['Draw', draw],
    ['Away win', away],
  ]
  return (
    <div role="img" aria-label={label} className="grid grid-cols-3 gap-2 sm:gap-3">
      {cells.map(([name, p], i) => {
        const on = leanIdx === i
        return (
          <div
            key={name}
            aria-hidden="true"
            className={`anim-rise rounded-md p-3 sm:p-4 ${on ? 'bg-signal text-on-signal' : 'bg-bg text-ink'}`}
            style={{ '--delay': `${i * 60}ms` } as React.CSSProperties}
          >
            <div className={`t-label ${on ? 'text-on-signal!' : ''}`}>{name}</div>
            <Numeral
              value={pctInt(p)}
              unit="%"
              size="lg"
              countUp
              delay={120 + i * 60}
              className={`mt-2 ${on ? '[&_.t-unit]:text-on-signal/60' : ''}`}
            />
            <TickBar
              value={p}
              ticks={20}
              tone={on ? 'on-hero' : 'ink'}
              track={on ? 'hero' : 'default'}
              delay={120 + i * 60}
              label={`${name} ${pct(p)}`}
              className="mt-3"
            />
          </div>
        )
      })}
    </div>
  )
}
