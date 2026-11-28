'use client'

import { useRef, type CSSProperties, type KeyboardEvent } from 'react'

// Segmented control: one fill element slides between equal segments with a transform; the
// label colour cross-fades. Arrow keys move across segments.
export default function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className = '',
}: {
  label?: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (v: T) => void
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const index = Math.max(
    0,
    options.findIndex(([v]) => v === value)
  )
  const n = options.length

  function onKey(e: KeyboardEvent) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next = (index + (e.key === 'ArrowRight' ? 1 : n - 1)) % n
    onChange(options[next][0])
    ref.current?.querySelectorAll('button')[next]?.focus()
  }

  return (
    <div className={`flex shrink-0 items-center gap-2.5 ${className}`}>
      {label && <span className="t-label whitespace-nowrap">{label}</span>}
      <div
        ref={ref}
        role="group"
        aria-label={label}
        onKeyDown={onKey}
        className="relative grid rounded-sm bg-bg p-[3px]"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
      >
        <i
          aria-hidden="true"
          className="absolute bottom-[3px] left-[3px] top-[3px] rounded-[8px] bg-inv"
          style={
            {
              width: `calc((100% - 6px) / ${n})`,
              transform: `translateX(${index * 100}%)`,
              transition: 'transform var(--dur-base) var(--ease-standard)',
            } as CSSProperties
          }
        />
        {options.map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === value}
            onClick={() => onChange(v)}
            style={{ transition: 'color var(--dur-fast) linear' }}
            className={`relative h-11 whitespace-nowrap px-3 lg:h-9 pt-[0.14em] font-display text-[16px] font-semibold uppercase leading-none tracking-[0.04em] ${
              v === value ? 'text-on-inv' : 'text-mut hover:text-ink'
            }`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  )
}
