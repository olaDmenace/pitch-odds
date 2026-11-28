import type { CSSProperties } from 'react'
import { filledTicks, splitTicks } from '@/lib/ticks'

const TONE = {
  ink: 'text-ink',
  signal: 'text-signal',
  info: 'text-info',
  hit: 'text-hit',
  'ink-2': 'text-ink-2',
  faint: 'text-faint',
  'on-hero': 'text-on-hero',
  'on-inv': 'text-on-inv',
} as const
export type TickTone = keyof typeof TONE

const HEIGHT = { sm: 'h-2.5', md: 'h-4', lg: 'h-7' } as const
const TRACK = { default: 'text-sunken', hero: 'text-on-hero/15', inv: 'text-on-inv/20' } as const

// Segmented tick bar for a single 0..1 value. Server component: the fill is a CSS stepped
// clip-path, so it costs no JavaScript. The real value lives in aria-label.
export default function TickBar({
  value,
  ticks = 30,
  tone = 'ink',
  size = 'md',
  track = 'default',
  delay = 120,
  animate = true,
  label,
  className = '',
}: {
  value: number
  ticks?: number
  tone?: TickTone
  size?: keyof typeof HEIGHT
  track?: keyof typeof TRACK
  delay?: number
  animate?: boolean
  label: string
  className?: string
}) {
  const filled = filledTicks(value, ticks)
  return (
    <div role="img" aria-label={label} className={`tick relative ${HEIGHT[size]} ${TRACK[track]} ${className}`}>
      <i
        aria-hidden="true"
        className={`tick absolute inset-y-0 left-0 block ${TONE[tone]} ${animate ? 'anim-ticks' : ''}`}
        style={{ width: `${(filled / ticks) * 100}%`, '--ticks': filled, '--delay': `${delay}ms` } as CSSProperties}
      />
    </div>
  )
}

// 1X2 bar: three runs (Home, Draw, Away - always in that order) with a 4px gap. The lean takes
// the signal colour; a "too close" match gets no orange at all. Runs fill in sequence.
export function TickRuns({
  parts,
  lean,
  ticks = 30,
  size = 'sm',
  animate = true,
  label,
  className = '',
}: {
  parts: [number, number, number]
  lean: 0 | 1 | 2 | null
  ticks?: number
  size?: keyof typeof HEIGHT
  animate?: boolean
  label: string
  className?: string
}) {
  const runs = splitTicks(parts, ticks)
  const base: TickTone[] = ['ink', 'faint', 'ink-2']
  return (
    <div role="img" aria-label={label} className={`flex gap-1 ${HEIGHT[size]} ${className}`}>
      {runs.map((n, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={`tick ${TONE[lean === i ? 'signal' : base[i]]} ${animate ? 'anim-ticks' : ''}`}
          style={{ flex: n, '--ticks': n, '--tick-dur': '420ms', '--delay': `${i * 120}ms` } as CSSProperties}
        />
      ))}
    </div>
  )
}
