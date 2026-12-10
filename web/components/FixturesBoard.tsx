'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react'
import ProbBar from './ProbBar'
import TeamLogo from './TeamLogo'
import LocalTime from './LocalTime'
import Numeral from './ui/Numeral'
import { usePro } from '@/lib/usePro'
import Segmented from './ui/Segmented'
import UiChip from './ui/Chip'
import { pct } from '@/lib/format'
import { pctInt } from '@/lib/ticks'
import type { FixtureVM } from '@/lib/fixtures'
import {
  filterAndSort,
  pageCount,
  pageSlice,
  parseView,
  type FixtureView,
} from '@/lib/fixturesView'
import { FOLLOWS_KEY, parseIds, serializeIds, toggleId } from '@/lib/follows'
import { trackEvent } from '@/lib/track'

export type { FixtureVM }

// Device-local "follow" set, read via useSyncExternalStore so it's hydration-safe (server snapshot
// is empty; the real value fills in on the client after mount) and lint-clean (no setState-in-effect).
const FOLLOWS_EVENT = 'pitchodds:follows-changed'
const readFollowsRaw = (): string => {
  try {
    return localStorage.getItem(FOLLOWS_KEY) ?? ''
  } catch {
    return ''
  }
}
function subscribeFollows(cb: () => void): () => void {
  window.addEventListener('storage', cb)
  window.addEventListener(FOLLOWS_EVENT, cb)
  return () => {
    window.removeEventListener('storage', cb)
    window.removeEventListener(FOLLOWS_EVENT, cb)
  }
}
function useFollows(): { set: Set<number>; toggle: (id: number) => void } {
  const raw = useSyncExternalStore(subscribeFollows, readFollowsRaw, () => '')
  const set = useMemo(() => new Set(parseIds(raw)), [raw])
  const toggle = useCallback((id: number) => {
    try {
      localStorage.setItem(FOLLOWS_KEY, serializeIds(toggleId(parseIds(readFollowsRaw()), id)))
      window.dispatchEvent(new Event(FOLLOWS_EVENT))
    } catch {
      /* storage unavailable (private mode) - following is a nicety, fail quietly */
    }
  }, [])
  return { set, toggle }
}
export type CompVM = {
  id: number
  name: string
  count: number
  emblem?: string | null
  lowConfidence?: boolean
}

export default function FixturesBoard({ items, comps }: { items: FixtureVM[]; comps: CompVM[] }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const view = parseView((k) => searchParams.get(k))
  const compById = useMemo(() => new Map(comps.map((c) => [c.id, c])), [comps])
  // Freeze "now" for the session so the today/this-week filter doesn't drift between renders.
  const now = useMemo(() => new Date(), [])
  const follows = useFollows()
  const [followingOnly, setFollowingOnly] = useState(false)

  // Ranking the whole slate by confidence is the Pro shortlist (/top). Until we know the
  // visitor is not a member the chosen sort is honoured, so a member never sees it flicker.
  const pro = usePro()
  const sort = view.sort === 'confident' && pro === false ? 'soon' : view.sort
  let filtered = filterAndSort(items, { ...view, sort }, now)
  if (followingOnly) filtered = filtered.filter((f) => follows.set.has(f.compId))
  const total = filtered.length
  const pages = pageCount(total)
  const page = Math.min(view.page, pages)
  const shown = pageSlice(filtered, page)

  function update(next: Partial<FixtureView>) {
    trackEvent('filter_changed', { filter: Object.keys(next).join(',') })
    const v = { ...view, ...next }
    const params = new URLSearchParams(searchParams.toString())
    const set = (k: string, val: string, def: string) =>
      val === def ? params.delete(k) : params.set(k, val)
    set('league', String(v.league), 'all')
    set('show', v.show, 'all')
    set('when', v.when, 'all')
    set('sort', v.sort, 'soon')
    // Any filter change resets to page 1; only an explicit page change keeps the rest.
    const onlyPage = 'page' in next && Object.keys(next).length === 1
    if (onlyPage) set('page', String(v.page), '1')
    else params.delete('page')
    router.replace(params.toString() ? `${pathname}?${params}` : pathname, { scroll: false })
  }

  return (
    <section aria-label="Fixtures" className="mt-10 lg:mt-8">
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-x-visible sm:px-0">
        <FilterChip
          active={view.league === 'all' && !followingOnly}
          onClick={() => {
            setFollowingOnly(false)
            update({ league: 'all' })
          }}
          label="All"
          count={items.length}
        />
        {follows.set.size > 0 && (
          <FilterChip
            active={followingOnly}
            onClick={() => {
              setFollowingOnly(true)
              update({ league: 'all' })
            }}
            label="Following"
            count={items.filter((i) => follows.set.has(i.compId)).length}
          />
        )}
        {comps.map((c) => (
          <FilterChip
            key={c.id}
            active={view.league === c.id && !followingOnly}
            onClick={() => {
              setFollowingOnly(false)
              update({ league: c.id })
            }}
            label={c.name}
            count={c.count}
            starred={follows.set.has(c.id)}
            onStar={() => {
              trackEvent('follow_toggled', { compId: c.id, on: !follows.set.has(c.id) })
              follows.toggle(c.id)
            }}
          />
        ))}
      </div>

      <div className="no-scrollbar -mx-4 mt-3 flex items-center gap-x-5 gap-y-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-x-visible sm:px-0">
        <Segmented
          label="Show"
          value={view.show}
          onChange={(v) => update({ show: v })}
          options={[
            ['all', 'All'],
            ['decisive', 'Clear pick'],
            ['close', 'Too close'],
          ]}
        />
        <Segmented
          label="When"
          value={view.when}
          onChange={(v) => update({ when: v })}
          options={[
            ['all', 'Any time'],
            ['today', 'Today'],
            ['week', 'This week'],
          ]}
        />
        <Segmented
          label="Sort"
          value={sort}
          onChange={(v) => {
            if (v === 'confident' && pro === false) router.push('/top')
            else update({ sort: v })
          }}
          options={[
            ['soon', 'Soonest'],
            ['confident', pro === false ? 'Most confident · Pro' : 'Most confident'],
          ]}
        />
      </div>

      {total === 0 ? (
        <div className="mt-8 rounded-md bg-bg p-6">
          <div className="t-display-md text-faint" aria-hidden="true">
            00
          </div>
          <p className="mt-2 text-mut">No fixtures match these filters. Try widening them.</p>
          <button
            type="button"
            onClick={() => {
              setFollowingOnly(false)
              update({ league: 'all', show: 'all', when: 'all' })
            }}
            className="press t-btn mt-4 inline-flex h-11 items-center rounded-sm border border-bd px-4 pt-[0.14em] hover:border-ink"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
          <div className="t-label mt-6 flex items-baseline justify-between">
            <span>
              {total} match{total === 1 ? '' : 'es'}
              {followingOnly
                ? ' · Following'
                : view.league !== 'all' && compById.get(view.league)
                  ? ` · ${compById.get(view.league)!.name}`
                  : ''}
            </span>
            {pages > 1 && (
              <span>
                Page {page} of {pages}
              </span>
            )}
          </div>

          {/* Re-keyed on the view so a filter change remounts the grid and it enters again. */}
          <div
            key={`${view.league}-${view.show}-${view.when}-${view.sort}-${page}-${followingOnly}`}
            className="anim-stagger mt-3 grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))]"
          >
            {shown.map((f, i) => (
              <Card key={f.id} f={f} comp={compById.get(f.compId)} index={i} />
            ))}
          </div>

          {pages > 1 && <Pager page={page} pages={pages} onGo={(p) => update({ page: p })} />}
        </>
      )}
    </section>
  )
}

function FilterChip({
  active,
  onClick,
  label,
  count,
  starred,
  onStar,
}: {
  active: boolean
  onClick: () => void
  label: string
  count: number
  starred?: boolean
  onStar?: () => void
}) {
  // A 32px pill inside a 44px hit area: the buttons are taller than the pill they sit in.
  return (
    <span
      className={`press my-1.5 inline-flex h-8 shrink-0 items-center rounded-full border font-display text-[16px] font-semibold uppercase leading-none tracking-[0.03em] ${
        active ? 'border-transparent bg-inv text-on-inv' : 'border-bd text-mut hover:border-ink hover:text-ink'
      }`}
    >
      <button
        type="button"
        aria-pressed={active}
        onClick={onClick}
        className={`-my-1.5 flex h-11 items-center pl-3.5 pt-[0.14em] ${onStar ? 'pr-1' : 'pr-3.5'}`}
      >
        {label}
        <span className={`ml-1.5 tabular-nums ${active ? 'opacity-60' : 'text-faint'}`}>{count}</span>
      </button>
      {onStar && (
        <button
          type="button"
          onClick={onStar}
          aria-pressed={!!starred}
          aria-label={starred ? `Unfollow ${label}` : `Follow ${label}`}
          title={starred ? 'Unfollow' : 'Follow'}
          className="-my-1.5 flex h-11 items-center pl-1 pr-3"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.7L12 17.4 6.1 20.8l1.3-6.7L2.5 9.5l6.6-.8z"
              fill={starred ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              className={starred && !active ? 'text-signal' : ''}
            />
          </svg>
        </button>
      )}
    </span>
  )
}

function Pager({ page, pages, onGo }: { page: number; pages: number; onGo: (p: number) => void }) {
  // Compact window of page numbers around the current page.
  const nums: number[] = []
  const from = Math.max(1, page - 2)
  const to = Math.min(pages, from + 4)
  for (let i = Math.max(1, to - 4); i <= to; i++) nums.push(i)
  const cell =
    'press grid h-10 min-w-10 place-items-center rounded-sm px-2 pt-[0.14em] font-display text-[18px] font-semibold uppercase leading-none tabular-nums'
  return (
    <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-1.5">
      <button
        type="button"
        onClick={() => onGo(page - 1)}
        disabled={page <= 1}
        className={`${cell} bg-bg text-ink disabled:bg-sunken disabled:text-faint`}
      >
        Prev
      </button>
      {nums.map((n) => (
        <button
          type="button"
          key={n}
          onClick={() => onGo(n)}
          aria-current={n === page ? 'page' : undefined}
          className={`${cell} ${n === page ? 'bg-inv text-on-inv' : 'bg-bg text-mut hover:text-ink'}`}
        >
          {n}
        </button>
      ))}
      <button
        type="button"
        onClick={() => onGo(page + 1)}
        disabled={page >= pages}
        className={`${cell} bg-bg text-ink disabled:bg-sunken disabled:text-faint`}
      >
        Next
      </button>
    </nav>
  )
}

// One numeral, one label, one bar: the card answers "who does the model lean to, and how
// strongly" in under three seconds. Everything else is grey.
function Card({ f, comp, index }: { f: FixtureVM; comp?: CompVM; index: number }) {
  const tight = f.leanKind === 'tight'
  const leanHome = !tight && f.leanName === f.home
  const leanAway = !tight && f.leanName === f.away
  const marker = <i aria-hidden="true" className="ml-auto block h-1.5 w-1.5 shrink-0 bg-signal" />
  return (
    <Link
      href={`/match/${f.id}`}
      onClick={() => trackEvent('match_opened', { compId: f.compId })}
      style={{ '--i': index } as CSSProperties}
      className="lift flex flex-col rounded-md bg-bg p-4"
    >
      <div className="t-label flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {comp && <TeamLogo src={comp.emblem ?? null} name={comp.name} size={14} />}
          <span className="truncate">{comp?.name ?? ''}</span>
        </span>
        <LocalTime iso={f.iso} />
      </div>

      <div className="mt-3 grid gap-1.5">
        <div className="t-team flex items-center gap-2">
          <TeamLogo src={f.homeCrest} name={f.home} size={22} />
          <span className="truncate">{f.home}</span>
          {leanHome && marker}
        </div>
        <div className="t-team flex items-center gap-2">
          <TeamLogo src={f.awayCrest} name={f.away} size={22} />
          <span className="truncate">{f.away}</span>
          {leanAway && marker}
        </div>
      </div>

      <div className="mt-4 flex items-end gap-4">
        <div className="shrink-0">
          <div className="t-label">
            {tight ? 'Too close to call' : f.leanKind === 'draw' ? 'Pick: draw' : 'Pick'}
          </div>
          <Numeral
            value={pctInt(f.leanP)}
            unit="%"
            size="md"
            countUp
            className={`mt-1 ${tight ? 'text-ink' : 'text-signal'}`}
          />
        </div>
        <div className="min-w-0 flex-1 pb-1">
          <ProbBar home={f.pHome} draw={f.pDraw} away={f.pAway} size="sm" />
          <div className="mt-1.5 flex justify-between text-[11px] font-semibold tabular-nums text-mut">
            <span>H {pct(f.pHome)}</span>
            <span>D {pct(f.pDraw)}</span>
            <span>A {pct(f.pAway)}</span>
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-bd pt-3 text-[12.5px] font-medium text-mut">
        <span>
          O2.5 <b className="font-bold tabular-nums">{pct(f.pOver)}</b>
        </span>
        <span>
          BTTS <b className="font-bold tabular-nums">{pct(f.pBtts)}</b>
        </span>
        {comp?.lowConfidence && (
          <UiChip variant="caution" size="sm">
            Low confidence
          </UiChip>
        )}
      </div>
      <p className="mt-2 line-clamp-2 text-[12.5px] leading-snug text-mut">{f.leanWhy}</p>
    </Link>
  )
}
