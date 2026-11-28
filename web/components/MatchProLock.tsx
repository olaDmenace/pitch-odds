import type { ReactNode } from 'react'
import Button from './ui/Button'
import Chip, { LockIcon } from './ui/Chip'

// A Pro-locked section on the match page: a lock chip, one sentence saying what is behind it,
// and the Go Pro button. It never renders (or blurs) a real number - there is nothing to peek at.
export default function MatchProLock({
  title,
  children,
  className = '',
}: {
  title?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`rounded-[12px] bg-surface p-4 ${className}`}>
      <div className="flex flex-wrap items-center gap-2.5">
        <Chip variant="pro" size="sm">
          <LockIcon size={11} />
          Pro
        </Chip>
        {title && <span className="t-label">{title}</span>}
      </div>
      <p className="t-body-sm mt-2.5 max-w-[60ch] text-mut">{children}</p>
      <Button href="/account" variant="hero" className="mt-3.5">
        Go Pro
      </Button>
    </div>
  )
}
