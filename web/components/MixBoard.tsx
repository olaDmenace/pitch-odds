'use client'

import { useState, useSyncExternalStore } from 'react'
import { track } from '@vercel/analytics'
import type { MixFixtureVM } from '@/lib/fixtures'
import {
  FREE_MIX_SIZE,
  MIX_SIZES,
  MIX_WINDOWS,
  type MixSize,
  type MixWindow,
  defaultWindow,
  encodeSet,
  pickRandom,
  windowFixtures,
} from '@/lib/mix'
import Link from 'next/link'
import { usePro } from '@/lib/usePro'
import MixCard from './MixCard'
import ShareBar from './ShareBar'
import Button from './ui/Button'
import Label from './ui/Label'
import Numeral from './ui/Numeral'
import Skeleton, { SkeletonGroup } from './ui/Skeleton'

// Hydration-safe "on the client yet?" flag: the server snapshot is false, the client snapshot is
// true — no setState-in-effect and no mismatch. The board's content depends on new Date() and
// Math.random(), so the server (and the hydration pass) must render a deterministic placeholder;
// the randomised pick appears only after mount. This also means every visitor gets their own
// shuffle instead of the one baked into the ISR-cached HTML.
const emptySubscribe = () => () => {}
const useMounted = () => useSyncExternalStore(emptySubscribe, () => true, () => false)

const GRID = 'grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))]'

// A card counts towards the combined probability when the model names a pick for it. A match
// that is too close to call has no pick, so it stays in the set but out of the sum.
const hasPick = (f: MixFixtureVM) => f.leanKind !== 'tight'

export default function MixBoard({ pool, baseUrl }: { pool: MixFixtureVM[]; baseUrl: string }) {
  // `now` is fixed at mount (lazy initialiser keeps render pure); windows are judged against it.
  const [now] = useState(() => new Date())
  const [win, setWin] = useState<MixWindow>(() => defaultWindow(pool, now))
  // Without Pro a Mix is FREE_MIX_SIZE matches. The first pick is drawn at that size and
  // grows to five once we know the visitor is a member, so nobody is shown a set they
  // cannot keep.
  const pro = usePro()
  const [size, setSize] = useState<MixSize | typeof FREE_MIX_SIZE>(FREE_MIX_SIZE)
  const [shown, setShown] = useState<MixFixtureVM[]>(() =>
    pickRandom(windowFixtures(pool, win, now), FREE_MIX_SIZE),
  )
  const mounted = useMounted()
  const [grown, setGrown] = useState(false)
  if (pro === true && !grown) {
    setGrown(true)
    setSize(5)
    setShown(pickRandom(windowFixtures(pool, win, now), 5))
  }

  const windowed = windowFixtures(pool, win, now)

  const reshuffle = (nextSize: MixSize | typeof FREE_MIX_SIZE, nextWin: MixWindow = win) => {
    const sub = windowFixtures(pool, nextWin, now)
    setShown(pickRandom(sub, nextSize))
    setSize(nextSize)
    setWin(nextWin)
    track('mix_surprise', { size: nextSize, window: nextWin })
  }

  const setKey = encodeSet(shown.map((f) => f.id))
  const url = `${baseUrl}/mix/${setKey}`

  if (!mounted)
    return (
      <SkeletonGroup className={`mt-8 ${GRID}`}>
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-[214px] rounded-md!" />
        ))}
      </SkeletonGroup>
    )

  // Combined probability: every pick in the set landing, matches treated as independent.
  const picks = shown.filter(hasPick)
  const combined = picks.reduce((p, f) => p * f.leanP, 1)
  const combinedPct = Math.round(combined * 100)
  const combinedText = picks.length === 0 ? null : combinedPct < 1 ? 'under 1%' : `${combinedPct}%`

  return (
    <>
      {/* Window: cluster the random pick to matches kicking off around the same time. */}
      <div className="mt-6">
        <Label>Window</Label>
        <div className="no-scrollbar -mx-4 mt-1 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-x-visible sm:px-0">
          {MIX_WINDOWS.map(({ key, label }) => {
            const count = windowFixtures(pool, key, now).length
            return (
              <Pill
                key={key}
                active={win === key}
                disabled={count === 0}
                onClick={() => reshuffle(size, key)}
              >
                {label}
                <span className={`ml-1.5 tabular-nums ${win === key && count > 0 ? 'opacity-60' : 'text-faint'}`}>
                  {count}
                </span>
              </Pill>
            )
          })}
        </div>
      </div>

      {/* Size */}
      <div className="mt-3">
        <Label>Matches in the set</Label>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {pro !== true && (
            <Pill active disabled={false} onClick={() => reshuffle(FREE_MIX_SIZE)}>
              {FREE_MIX_SIZE}
            </Pill>
          )}
          {MIX_SIZES.map((n) =>
            pro === true ? (
              <Pill
                key={n}
                active={size === n}
                disabled={n > windowed.length && windowed.length > 0}
                onClick={() => reshuffle(n)}
              >
                {n}
              </Pill>
            ) : (
              <Link
                key={n}
                href="/account"
                aria-label={`${n} matches - a Pro feature`}
                className="group flex h-11 shrink-0 items-center"
              >
                <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-bd px-3.5 pt-[0.14em] font-display text-[16px] font-semibold uppercase leading-none tracking-[0.03em] text-faint group-hover:border-ink group-hover:text-ink">
                  {n}
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                </span>
              </Link>
            )
          )}
        </div>
        {pro === false && (
          <p className="mt-1.5 max-w-[60ch] text-[12.5px] leading-snug text-mut">
            A free Mix is {FREE_MIX_SIZE} matches. Sets of 5 to 20 are for{' '}
            <Link href="/account" className="font-semibold text-ink underline underline-offset-4">
              Pro members
            </Link>
            .
          </p>
        )}
      </div>

      {windowed.length === 0 ? (
        <div className="mt-8 rounded-md bg-bg p-6">
          <div className="t-display-md text-faint" aria-hidden="true">
            00
          </div>
          <p className="mt-2 text-mut">No fixtures in this window - try a wider one.</p>
        </div>
      ) : (
        <>
          {/* Re-keyed on the set so a reshuffle remounts the rows and they enter again. */}
          <div key={setKey} className={`anim-stagger mt-6 ${GRID}`}>
            {shown.map((f, i) => (
              <MixCard key={f.id} f={f} selected={hasPick(f)} index={i} />
            ))}
          </div>

          {/* Slip bar: pinned above the tab bar under 1024px, to the viewport edge from there. */}
          <section
            aria-label={
              combinedText
                ? `Your mix: ${picks.length} pick${picks.length === 1 ? '' : 's'}, ${combinedText} combined probability`
                : 'Your mix: no clear picks in this set'
            }
            className="sticky bottom-[calc(var(--tabbar-h)+env(safe-area-inset-bottom))] z-10 mt-4 flex items-center justify-between gap-4 rounded-md bg-inv px-4 py-3 text-on-inv shadow-overlay lg:bottom-0 lg:px-5"
          >
            <div className="min-w-0">
              <div className="t-label text-inv-mut!">
                {picks.length === 0
                  ? 'No clear picks in this set'
                  : `All ${picks.length} pick${picks.length === 1 ? '' : 's'} land`}
              </div>
              {picks.length > 0 && (
                <div className="mt-1 flex items-baseline gap-2.5">
                  {combinedPct < 1 ? (
                    <Numeral value="<1" unit="%" size="md" className="[&_.t-unit]:text-inv-mut" />
                  ) : (
                    <Numeral
                      key={setKey}
                      value={combinedPct}
                      unit="%"
                      size="md"
                      countUp
                      className="[&_.t-unit]:text-inv-mut"
                    />
                  )}
                  <span className="hidden text-[12px] leading-snug text-inv-mut sm:inline">
                    combined probability, matches treated as independent
                  </span>
                </div>
              )}
            </div>
            <Button variant="signal" onClick={() => reshuffle(size)}>
              Surprise me
            </Button>
          </section>
          <p className="mt-2 text-[12px] leading-snug text-mut sm:hidden">
            Combined probability treats the matches as independent.
          </p>

          {shown.length > 0 && <ShareBar url={url} count={shown.length} />}
        </>
      )}
    </>
  )
}

// A 32px pill inside a 44px hit area, matching the fixture filters: outline at rest, solid
// inverse when active, sunken when there is nothing behind it.
function Pill({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean
  disabled: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className="group flex h-11 shrink-0 items-center"
    >
      <span
        className={`press inline-flex h-8 items-center rounded-full border px-3.5 pt-[0.14em] font-display text-[16px] font-semibold uppercase leading-none tracking-[0.03em] ${
          disabled
            ? 'border-transparent bg-sunken text-faint'
            : active
              ? 'border-transparent bg-inv text-on-inv'
              : 'border-bd text-mut group-hover:border-ink group-hover:text-ink'
        }`}
      >
        {children}
      </span>
    </button>
  )
}
