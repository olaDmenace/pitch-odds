import type { ElementType, ReactNode } from 'react'

// The small uppercase eyebrow above every block.
export default function Label({
  as: Tag = 'div',
  className = '',
  children,
}: {
  as?: ElementType
  className?: string
  children: ReactNode
}) {
  return <Tag className={`t-label ${className}`}>{children}</Tag>
}
