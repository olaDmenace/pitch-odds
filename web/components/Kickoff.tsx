'use client'

import { useEffect, useState } from 'react'
import Chip from './ui/Chip'

// Countdown to kickoff: renders nothing until mounted (SSR/hydration safe), nothing once the
// match has started (LiveMatchPanel takes over), and only ticks while someone is looking -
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
    <Chip size="sm" className="anim-fade tabular-nums">
      <span className="dot-live scale-[0.6]" aria-hidden="true" />
      kicks off in {when}
    </Chip>
  )
}
