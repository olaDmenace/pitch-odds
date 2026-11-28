import type { ElementType, ReactNode } from 'react'

const TONE = {
  bg: 'bg-bg text-ink',
  surface: 'bg-surface text-ink',
  inv: 'bg-inv text-on-inv [&_.t-label]:text-inv-mut',
  hero: 'bg-hero text-on-hero [&_.t-label]:text-on-hero',
  signal: 'bg-signal text-on-signal [&_.t-label]:text-on-signal',
} as const

// The flat, chunky container everything sits in. No gradients, glow or glass - a solid fill
// and a generous radius. `lg` radius is for the one hero block and for sheets.
export default function Block({
  as: Tag = 'div',
  tone = 'bg',
  radius = 'md',
  pad = true,
  className = '',
  children,
  ...rest
}: {
  as?: ElementType
  tone?: keyof typeof TONE
  radius?: 'sm' | 'md' | 'lg'
  pad?: boolean
  className?: string
  children: ReactNode
  [key: string]: unknown
}) {
  const r = radius === 'lg' ? 'rounded-lg' : radius === 'sm' ? 'rounded-[12px]' : 'rounded-md'
  return (
    <Tag className={`${TONE[tone]} ${r} ${pad ? 'p-4 sm:p-5 lg:p-6' : ''} ${className}`} {...rest}>
      {children}
    </Tag>
  )
}
