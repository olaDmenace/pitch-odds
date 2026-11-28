'use client'

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'

// Scroll reveal that never hides server-rendered content: an element is only set to "pending"
// if it is below the viewport after hydration, and it plays once.
export default function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode
  delay?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Already on screen at hydration: leave it visible, no animation, no flash.
    if (el.getBoundingClientRect().top < innerHeight * 0.9) return
    el.dataset.reveal = 'pending'
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        el.dataset.reveal = 'in'
        io.disconnect()
      },
      { threshold: 0.2, rootMargin: '0px 0px -10% 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div ref={ref} className={className} style={{ '--delay': `${delay}ms` } as CSSProperties}>
      {children}
    </div>
  )
}
