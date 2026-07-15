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

// "Live now" chips on the fixtures page. Renders nothing when no match is in play — which is
// most of the time — so the page stays exactly as it was outside match hours.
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
        /* transient — next tick retries */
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
    <div className="mt-6">
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-mut">
        <span
          className="inline-block h-2 w-2 animate-pulse rounded-full"
          style={{ background: 'var(--home)' }}
        />
        Live now
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {live.map((m) => (
          <Link
            key={m.id}
            href={`/match/${m.id}`}
            className="rounded-xl border border-bd bg-surface px-3.5 py-2 text-[14px] transition hover:border-home"
          >
            {m.home} <b className="font-display">{m.homeGoals}–{m.awayGoals}</b> {m.away}
            <span className="ml-2 text-xs text-mut">
              {m.status === 'PAUSED' ? 'HT' : m.minute != null ? `~${m.minute}′` : 'LIVE'}
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
