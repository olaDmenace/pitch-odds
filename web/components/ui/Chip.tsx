import type { ReactNode } from 'react'

const VARIANT = {
  outline: 'border-bd text-mut bg-transparent',
  solid: 'border-transparent bg-inv text-on-inv',
  hit: 'border-transparent bg-hit text-on-hit',
  miss: 'border-transparent bg-miss text-on-miss',
  pending: 'border-ink/40 text-mut bg-transparent',
  pro: 'border-transparent bg-hero text-on-hero',
  live: 'border-transparent bg-signal text-on-signal',
  info: 'border-transparent bg-info text-on-info',
  // Low confidence is information, not an alarm: outlined, never red.
  caution: 'border-ink text-mut bg-transparent',
} as const
export type ChipVariant = keyof typeof VARIANT

// Chips always carry a word, so colour is never the only signal. A hit and a miss are the
// same size and weight on purpose.
export default function Chip({
  variant = 'outline',
  size = 'md',
  className = '',
  children,
}: {
  variant?: ChipVariant
  size?: 'md' | 'sm'
  className?: string
  children: ReactNode
}) {
  const s = size === 'sm' ? 'h-[22px] px-2 text-[14px]' : 'h-7 px-3 text-[16px]'
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border pt-[0.12em] font-display font-semibold uppercase leading-none tracking-[0.03em] ${s} ${VARIANT[variant]} ${className}`}
    >
      {children}
    </span>
  )
}

export function LockIcon({ size = 12 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  )
}
