import type { CSSProperties } from 'react'
import { pct } from '@/lib/format'

const N = 5
// Five steps from the empty track to full ink. The share is how much ink is mixed in.
const RAMP = [0, 18, 40, 68, 100] as const

export default function Heatmap({ matrix, homeName, awayName }: { matrix: number[][]; homeName: string; awayName: string }) {
  let max = 0
  let topX = 0
  let topY = 0
  for (let x = 0; x <= N; x++) {
    for (let y = 0; y <= N; y++) {
      const v = matrix[x]?.[y] ?? 0
      if (v > max) {
        max = v
        topX = x
        topY = y
      }
    }
  }
  const label =
    max > 0
      ? `Exact-score grid, ${homeName} goals across and ${awayName} goals down. Most likely score ${topX}-${topY} at ${pct(max)}.`
      : `Exact-score grid, ${homeName} goals across and ${awayName} goals down.`

  return (
    <div>
      <div
        role="img"
        aria-label={label}
        className="grid max-w-[430px] gap-[3px]"
        style={{ gridTemplateColumns: `auto repeat(${N + 1}, 1fr)` }}
      >
        <div />
        {Array.from({ length: N + 1 }, (_, x) => (
          <div key={`hx${x}`} aria-hidden="true" className="t-label grid place-items-center pb-1">
            {x}
          </div>
        ))}
        {Array.from({ length: N + 1 }, (_, y) => (
          <Row key={`r${y}`} y={y} max={max} top={max > 0 ? [topX, topY] : null} matrix={matrix} />
        ))}
      </div>
      <p className="t-body-sm mt-3 text-mut">
        Full exact-score distribution ({homeName} goals → / {awayName} goals ↓). Individual scorelines are
        inherently low-confidence; the spread is the point.
      </p>
    </div>
  )
}

function Row({ y, max, top, matrix }: { y: number; max: number; top: [number, number] | null; matrix: number[][] }) {
  return (
    <>
      <div aria-hidden="true" className="t-label grid place-items-center pr-1.5">
        {y}
      </div>
      {Array.from({ length: N + 1 }, (_, x) => {
        const v = matrix[x]?.[y] ?? 0
        const isTop = top != null && top[0] === x && top[1] === y
        const step = max > 0 ? Math.min(4, Math.round((v / max) * 4)) : 0
        // Cells fade in along the diagonals, 12ms apart, never later than 300ms.
        const style = {
          '--delay': `${Math.min((x + y) * 12, 300)}ms`,
          ...(isTop ? {} : { background: `color-mix(in srgb, var(--ink) ${RAMP[step]}%, var(--sunken))` }),
        } as CSSProperties
        return (
          <div
            key={`c${x}${y}`}
            aria-hidden="true"
            className={`anim-fade grid aspect-square place-items-center rounded-xs text-[11px] font-semibold tabular-nums ${
              isTop ? 'bg-signal text-on-signal' : step >= 3 ? 'text-on-inv' : 'text-ink'
            }`}
            style={style}
          >
            {v > 0.04 ? Math.round(v * 100) : ''}
          </div>
        )
      })}
    </>
  )
}
