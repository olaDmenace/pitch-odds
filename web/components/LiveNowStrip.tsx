'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

type LiveItem = {
  id: number
  home: string
  away: string
  homeGoals: number
  awayGoals: number
  minute: number | null
  status: string
}

// "Live now" chips on the fixtures page: inverse chips with the pulsing dot. Renders nothing
// when no match is in play - which is most of the time - so the page stays exactly as it was
// outside match hours.
export default function LiveNowStrip() {
  const [live, setLive] = useState<LiveItem[]>([])

  useEffect(() => {
    let stop = false
    async function tick() {
      try {
        const res = await fetch('/api/v1/live')
        const j = await res.json()
        if (!stop) setLive(j.live ?? [])
      } catch {
        /* transient - next tick retries */
      }
    }
    tick()
    const t = setInterval(tick, 60_000)
    return () => {
      stop = true
      clearInterval(t)
    }
  }, [])

  if (live.length === 0) return null

  return (
    <section aria-label="Live now" className="anim-rise mt-6" style={{ '--delay': '60ms' } as React.CSSProperties}>
      <div className="t-label flex items-center gap-2">
        <span className="dot-live" aria-hidden="true" />
        Live now
      </div>
      <div className="no-scrollbar scroll-fade mt-2.5 flex gap-2 overflow-x-auto pr-6">
        {live.map((m) => (
          <Link
            key={m.id}
            href={`/match/${m.id}`}
            className="press flex h-14 shrink-0 items-center gap-3 rounded-[12px] bg-inv px-4 text-on-inv"
          >
            <span className="text-[13.5px] font-bold">{m.home}</span>
            {/* Re-keyed on the score so a goal re-runs the flash and digit roll, and only then. */}
            <span
              key={`${m.homeGoals}-${m.awayGoals}`}
              className="anim-flash rounded-xs px-1.5 pt-[0.14em] font-display text-[22px] font-semibold leading-none tabular-nums"
            >
              <span className="anim-roll">
                {m.homeGoals}-{m.awayGoals}
              </span>
            </span>
            <span className="text-[13.5px] font-bold">{m.away}</span>
            <span className="t-label text-inv-mut!">
              {m.status === 'PAUSED' ? 'HT' : m.minute != null ? `${m.minute}'` : 'Live'}
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}
