'use client'

import { useEffect, useState } from 'react'
import { lean1x2, pct } from '@/lib/format'
import { pctInt } from '@/lib/ticks'
import Label from './ui/Label'
import { TickRuns } from './ui/TickBar'
import MatchProLock from './MatchProLock'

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
        /* transient - next tick retries */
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

  const lean = probs ? lean1x2(probs.p_home, probs.p_draw, probs.p_away) : null
  const leanIdx =
    !lean || lean.kind === 'tight' ? null : (['home', 'draw', 'away'].indexOf(lean.side) as 0 | 1 | 2)
  const cells: [string, number][] = probs
    ? [
        ['Home win', probs.p_home],
        ['Draw', probs.p_draw],
        ['Away win', probs.p_away],
      ]
    : []

  return (
    <section aria-label="Live" className="anim-rise mt-3 rounded-md bg-bg p-4 sm:p-5">
      <Label className="flex items-center gap-2">
        <span className="dot-live" aria-hidden="true" />
        Live {clock}
      </Label>
      <div className="t-display-sm mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="sr-only">
          {home} {state.home_goals}, {away} {state.away_goals}
        </span>
        <span aria-hidden="true">{home}</span>
        {/* Re-keyed on the score so a goal re-runs the flash and digit roll, and only then. */}
        <span
          key={`${state.home_goals}-${state.away_goals}`}
          aria-hidden="true"
          className="anim-flash rounded-xs px-1.5 pt-[0.1em]"
        >
          <span className="anim-roll">
            {state.home_goals}-{state.away_goals}
          </span>
        </span>
        <span aria-hidden="true">{away}</span>
      </div>
      {probs ? (
        <div className="mt-4">
          {/* The tick bar below carries the spoken values; these numerals are the visual copy. */}
          <div aria-hidden="true" className="grid grid-cols-3 gap-2">
            {cells.map(([name, p], i) => (
              <div key={name}>
                <div className="t-label">{name}</div>
                {/* Re-keyed on the shown value: an unchanged poll leaves it still. */}
                <span
                  key={pctInt(p)}
                  className={`anim-flash t-num-md mt-1 inline-flex items-baseline rounded-xs px-1 ${
                    leanIdx === i ? 'text-signal' : 'text-ink'
                  }`}
                >
                  <span className="anim-roll">{pctInt(p)}</span>
                  <span className="t-unit">%</span>
                </span>
              </div>
            ))}
          </div>
          <TickRuns
            parts={[probs.p_home, probs.p_draw, probs.p_away]}
            lean={leanIdx}
            size="md"
            label={`In-play: home win ${pct(probs.p_home)}, draw ${pct(probs.p_draw)}, away win ${pct(probs.p_away)}`}
            className="mt-3"
          />
          <p className="t-body-sm mt-3 text-mut">
            In-play probabilities - the pre-match model conditioned on the current score and an
            estimated minute. Scores refresh on a batch tick and can lag the pitch by several
            minutes. Beta. Not betting advice.
          </p>
        </div>
      ) : !pro ? (
        <MatchProLock title="In-play probabilities" className="mt-4">
          Win probabilities re-adjust live as the score changes - a Pro feature.
        </MatchProLock>
      ) : null}
    </section>
  )
}
