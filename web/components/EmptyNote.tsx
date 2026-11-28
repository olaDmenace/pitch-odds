import type { ReactNode } from 'react'

// The empty state: a ghost numeral, one sentence and one action. The numeral is decoration
// (faint, hidden from assistive tech); the sentence carries the meaning.
export default function EmptyNote({
  numeral = '00',
  children,
  action,
  className = '',
}: {
  numeral?: string
  children: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={`rounded-md bg-bg p-4 sm:p-5 lg:p-6 ${className}`}>
      <div className="t-display-md text-faint" aria-hidden="true">
        {numeral}
      </div>
      <p className="mt-2 max-w-[56ch] text-mut">{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
