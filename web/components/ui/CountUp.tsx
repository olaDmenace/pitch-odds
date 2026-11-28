'use client'

import { useEffect, useRef } from 'react'

const easeOut = (t: number) => 1 - Math.pow(1 - t, 4)

// Count-up for a whole number. The server renders the final value and the screen-reader copy
// always holds it; the animation is visual only and runs once per mount. Values under 10 do
// not count (a 0-to-7 tick reads as a glitch).
export default function CountUp({
  value,
  duration = 700,
  delay = 120,
}: {
  value: number
  duration?: number
  delay?: number
}) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || value < 10 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    const start = performance.now() + delay
    el.textContent = '0'
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      el.textContent = String(Math.round(value * easeOut(t)))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      el.textContent = String(value)
    }
  }, [value, duration, delay])
  return (
    <>
      <span ref={ref} aria-hidden="true">
        {value}
      </span>
      <span className="sr-only">{value}</span>
    </>
  )
}
