'use client'

import { useEffect, useState } from 'react'
import ProbBar from './ProbBar'

type LiveState = {
  status: string
  minute_est: number | null
  home_goals: number
  away_goals: number
} | null
type LiveProbs = { p_home: number; p_draw: number; p_away: number } | null

// Live panel on the match page. Polls the per-match live endpoint once a minute; renders
// nothing at all unless the match is actually in play, so pre-match pages are untouched.
export default function LiveMatchPanel({
  matchId,
  pro,
  home,
  away,
}: {
  matchId: number
  pro: boolean
  home: string
  away: string
}) {
  const [state, setState] = useState<LiveState>(null)
  const [probs, setProbs] = useState<LiveProbs>(null)

  useEffect(() => {
    let stop = false
    async function tick() {
      try {
        const res = await fetch(`/api/live/${matchId}`, { cache: 'no-store' })
        const j = await res.json()
        if (!stop) {
          setState(j.state)
          setProbs(j.probs)
        }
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
  }, [matchId])

  if (!state || (state.status !== 'IN_PLAY' && state.status !== 'PAUSED')) return null

  const clock =
    state.status === 'PAUSED'
      ? '· half-time'
      : state.minute_est != null
        ? `· ~${state.minute_est}′`
        : ''

  return (
    <div className="mt-5 rounded-2xl border border-home/40 bg-surface px-4 py-4">
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-mut">
        <span
          className="inline-block h-2 w-2 animate-pulse rounded-full"
          style={{ background: 'var(--home)' }}
        />
        Live {clock}
      </div>
      <div className="mt-2 font-display text-3xl font-extrabold tracking-tight">
        {home} {state.home_goals}–{state.away_goals} {away}
      </div>
      {probs ? (
        <div className="mt-3">
          <ProbBar home={probs.p_home} draw={probs.p_draw} away={probs.p_away} />
          <p className="mt-2 text-xs leading-relaxed text-mut">
            In-play probabilities — the pre-match model conditioned on the current score and an
            estimated minute. Scores refresh on a batch tick and can lag the pitch by several
            minutes. Beta. Not betting advice.
          </p>
        </div>
      ) : !pro ? (
        <p className="mt-3 text-[13px] text-mut">
          Win probabilities re-adjust live as the score changes — a{' '}
          <a href="/account" className="text-home">
            Pro
          </a>{' '}
          feature.
        </p>
      ) : null}
    </div>
  )
}
