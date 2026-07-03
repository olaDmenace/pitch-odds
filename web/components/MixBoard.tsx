'use client'

import { useState, useSyncExternalStore } from 'react'
import { track } from '@vercel/analytics'
import type { MixFixtureVM } from '@/lib/fixtures'
import {
  MIX_SIZES,
  MIX_WINDOWS,
  type MixSize,
  type MixWindow,
  defaultWindow,
  encodeSet,
  pickRandom,
  windowFixtures,
} from '@/lib/mix'
import MixCard from './MixCard'
import ShareBar from './ShareBar'

// Hydration-safe "on the client yet?" flag: the server snapshot is false, the client snapshot is
// true — no setState-in-effect and no mismatch. The board's content depends on new Date() and
// Math.random(), so the server (and the hydration pass) must render a deterministic placeholder;
// the randomised pick appears only after mount. This also means every visitor gets their own
// shuffle instead of the one baked into the ISR-cached HTML.
const emptySubscribe = () => () => {}
const useMounted = () => useSyncExternalStore(emptySubscribe, () => true, () => false)

export default function MixBoard({ pool, baseUrl }: { pool: MixFixtureVM[]; baseUrl: string }) {
  // `now` is fixed at mount (lazy initialiser keeps render pure); windows are judged against it.
  const [now] = useState(() => new Date())
  const [win, setWin] = useState<MixWindow>(() => defaultWindow(pool, now))
  const [size, setSize] = useState<MixSize>(5)
  const [shown, setShown] = useState<MixFixtureVM[]>(() =>
    pickRandom(windowFixtures(pool, win, now), 5),
  )
  const mounted = useMounted()

  const windowed = windowFixtures(pool, win, now)

  const reshuffle = (nextSize: MixSize, nextWin: MixWindow = win) => {
    const sub = windowFixtures(pool, nextWin, now)
    setShown(pickRandom(sub, nextSize))
    setSize(nextSize)
    setWin(nextWin)
    track('mix_surprise', { size: nextSize, window: nextWin })
  }

  const url = `${baseUrl}/mix/${encodeSet(shown.map((f) => f.id))}`

  if (!mounted) return <p className="mt-8 text-mut">Shuffling a set…</p>

  return (
    <>
      {/* Window: cluster the random pick to matches kicking off around the same time. */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {MIX_WINDOWS.map(({ key, label }) => {
          const count = windowFixtures(pool, key, now).length
          return (
            <button
              key={key}
              disabled={count === 0}
              aria-pressed={win === key}
              onClick={() => reshuffle(size, key)}
              className={`rounded-full border px-3.5 py-1.5 text-[13px] transition disabled:opacity-40 ${
                win === key
                  ? 'border-home bg-home font-semibold text-on-home'
                  : 'border-bd bg-surface text-mut hover:text-ink'
              }`}
            >
              {label} <span className="opacity-60">{count}</span>
            </button>
          )
        })}
      </div>

      {/* Size + reshuffle */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {MIX_SIZES.map((n) => (
          <button
            key={n}
            disabled={n > windowed.length && windowed.length > 0}
            aria-pressed={size === n}
            onClick={() => reshuffle(n)}
            className={`rounded-full border px-4 py-1.5 text-[13px] font-semibold transition disabled:opacity-40 ${
              size === n ? 'border-home bg-home text-on-home' : 'border-bd bg-surface text-mut hover:text-ink'
            }`}
          >
            {n}
          </button>
        ))}
        <button
          onClick={() => reshuffle(size)}
          className="ml-1 rounded-full border border-bd bg-surface px-4 py-1.5 text-[13px] font-semibold text-ink transition hover:border-home/50"
        >
          ⤮ Surprise me
        </button>
      </div>

      {windowed.length === 0 ? (
        <p className="mt-8 text-mut">No fixtures in this window — try a wider one.</p>
      ) : (
        <>
          <div className="mt-6 grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))]">
            {shown.map((f) => (
              <MixCard key={f.id} f={f} />
            ))}
          </div>
          {shown.length > 0 && <ShareBar url={url} count={shown.length} />}
        </>
      )}
    </>
  )
}
