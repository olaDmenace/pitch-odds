import Link from 'next/link'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

const VARIANT = {
  primary: 'bg-inv text-on-inv',
  signal: 'bg-signal text-on-signal',
  hero: 'bg-hero text-on-hero',
  ghost: 'bg-transparent text-ink border border-bd hover:border-ink',
  // For use on top of a hero block: ink button, hero-yellow text.
  ink: 'bg-on-hero text-hero',
} as const
export type ButtonVariant = keyof typeof VARIANT

export const buttonClass = (variant: ButtonVariant = 'primary', size: 'md' | 'sm' = 'md', full = false) =>
  `press t-btn inline-flex shrink-0 items-center justify-center gap-2.5 whitespace-nowrap pt-[0.14em] ${
    size === 'sm' ? 'h-9 rounded-[8px] px-3 text-[16px]' : 'h-12 rounded-sm px-[18px] lg:h-11'
  } ${VARIANT[variant]} ${full ? 'w-full' : ''}`

type Props = {
  href?: string
  variant?: ButtonVariant
  size?: 'md' | 'sm'
  full?: boolean
  arrow?: boolean
  className?: string
  children: ReactNode
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'>

// Buttons are Teko, uppercase, chunky: 48 tall on touch, 44 on desktop. `arrow` adds the
// chevron that nudges 4px on hover or press.
export default function Button({ href, variant, size, full, arrow, className = '', children, ...rest }: Props) {
  const cls = `${buttonClass(variant, size, full)} ${className}`
  const body = (
    <>
      {children}
      {arrow && (
        <span className="arrow" aria-hidden="true">
          &rarr;
        </span>
      )}
    </>
  )
  if (href) {
    return (
      <Link href={href} className={cls}>
        {body}
      </Link>
    )
  }
  return (
    <button type="button" className={cls} {...rest}>
      {body}
    </button>
  )
}
