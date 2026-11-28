import type { CSSProperties, ReactNode } from 'react'

// A placeholder in the final layout. Wrap a group in <SkeletonGroup> so nothing shows for the
// first 200ms - a fast load never flashes a skeleton.
export default function Skeleton({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden="true" className={`sk ${className}`} style={style} />
}

export function SkeletonGroup({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-label="Loading" className={`anim-skeleton ${className}`}>
      {children}
    </div>
  )
}
