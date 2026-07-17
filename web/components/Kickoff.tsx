'use client'

import { useEffect, useState } from 'react'

// Countdown to kickoff: renders nothing until mounted (SSR/hydration safe), nothing once the
// match has started (LiveMatchPanel takes over), and only ticks while someone is looking —
// a minute-resolution interval, not a per-second timer.
export default function Kickoff({ utcDate }: { utcDate: string }) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    const update = () => setNow(Date.now())
    // First paint happens on the next frame (never synchronously in the effect),
    // then a minute-resolution interval keeps it honest.
    const raf = requestAnimationFrame(update)
    const t = setInterval(update, 30_000)
    return () => {
      cancelAnimationFrame(raf)
      clearInterval(t)
    }
  }, [])
  if (now === null) return null

  const diff = new Date(utcDate).getTime() - now
  if (diff <= 0 || diff > 48 * 3600_000) return null

  const h = Math.floor(diff / 3600_000)
  const m = Math.floor((diff % 3600_000) / 60_000)
  const when =
    h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : m > 1 ? `${m} min` : 'moments'

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-bd bg-surface px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-mut">
      <span className="relative flex h-1.5 w-1.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-home opacity-60" />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-home" />
      </span>
      kicks off in {when}
    </span>
  )
}
