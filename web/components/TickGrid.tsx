import type { CSSProperties } from 'react'

export type GridTick = { key: string | number; hit: boolean }

// A grid of settled outcomes, one tick each, oldest on the left. A hit and a miss are the
// same size and weight - only the fill differs - and the counts live in aria-label. Ticks
// pop in left to right, 10ms apart, once per mount.
export default function TickGrid({
  ticks,
  label,
  tone = 'default',
  delay = 120,
  className = '',
}: {
  ticks: GridTick[]
  label: string
  // 'inv' is for use on an inverse block, where the miss fill has to flip to stay visible.
  tone?: 'default' | 'inv'
  delay?: number
  className?: string
}) {
  const miss = tone === 'inv' ? 'bg-on-inv' : 'bg-miss'
  return (
    <div role="img" aria-label={label} className={`flex flex-wrap gap-[3px] ${className}`}>
      {ticks.map((t, i) => (
        <i
          key={t.key}
          aria-hidden="true"
          className={`anim-pop block h-4 w-1.5 rounded-[1px] ${t.hit ? 'bg-hit' : miss}`}
          style={{ '--delay': `${delay + i * 10}ms` } as CSSProperties}
        />
      ))}
    </div>
  )
}

export function TickLegend({ tone = 'default', className = '' }: { tone?: 'default' | 'inv'; className?: string }) {
  return (
    <div className={`flex gap-4 text-[11px] ${tone === 'inv' ? 'text-inv-mut' : 'text-mut'} ${className}`}>
      <span className="inline-flex items-center gap-1.5">
        <i aria-hidden="true" className="block h-2.5 w-1.5 rounded-[1px] bg-hit" /> Hit
      </span>
      <span className="inline-flex items-center gap-1.5">
        <i aria-hidden="true" className={`block h-2.5 w-1.5 rounded-[1px] ${tone === 'inv' ? 'bg-on-inv' : 'bg-miss'}`} /> Miss
      </span>
    </div>
  )
}
