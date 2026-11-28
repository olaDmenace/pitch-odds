import type { ReactNode } from 'react'
import CountUp from './CountUp'

const SIZE = {
  xl: 't-display-xl',
  lg: 't-num-lg',
  md: 't-num-md',
  sm: 't-num-sm',
} as const

// The hero of a block: one oversized numeral with a small quiet unit. `value` may be a number
// (optionally counted up) or pre-formatted text such as "0.198" or "7/8".
export default function Numeral({
  value,
  unit,
  size = 'md',
  countUp = false,
  delay,
  className = '',
}: {
  value: number | string
  unit?: ReactNode
  size?: keyof typeof SIZE
  countUp?: boolean
  delay?: number
  className?: string
}) {
  return (
    <span className={`${SIZE[size]} inline-flex items-baseline ${className}`}>
      {typeof value === 'number' && countUp ? <CountUp value={value} delay={delay} /> : value}
      {unit != null && <span className="t-unit">{unit}</span>}
    </span>
  )
}
