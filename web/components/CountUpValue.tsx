'use client'

import { useEffect, useRef } from 'react'

const easeOut = (t: number) => 1 - Math.pow(1 - t, 4)
const fmt = (v: number, decimals: number) =>
  v.toLocaleString('en-GB', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })

// Count-up for figures the whole-number CountUp cannot show: grouped thousands (1,204) and
// decimals (0.198). Same contract: the server renders the final value, the screen-reader copy
// always holds it, and the animation is visual only and runs once per mount. Whole numbers
// under 10 do not count.
export default function CountUpValue({
  value,
  decimals = 0,
  delay = 120,
}: {
  value: number
  decimals?: number
  delay?: number
}) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !Number.isFinite(value)) return
    if ((decimals === 0 && value < 10) || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Duration comes from the shared data-motion token.
    const token = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur-data'))
    const duration = Number.isFinite(token) && token > 0 ? token : 700
    let raf = 0
    const start = performance.now() + delay
    el.textContent = fmt(0, decimals)
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      el.textContent = fmt(value * easeOut(t), decimals)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      el.textContent = fmt(value, decimals)
    }
  }, [value, decimals, delay])
  return (
    <>
      <span ref={ref} aria-hidden="true">
        {fmt(value, decimals)}
      </span>
      <span className="sr-only">{fmt(value, decimals)}</span>
    </>
  )
}
