'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import ProbBar from './ProbBar'
import TeamLogo from './TeamLogo'
import { leanText, pct } from '@/lib/format'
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
      /* storage unavailable (private mode) — following is a nicety, fail quietly */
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

  let filtered = filterAndSort(items, view, now)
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
    <>
      <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto sm:flex-wrap sm:overflow-x-visible">
        <Chip
          active={view.league === 'all' && !followingOnly}
          onClick={() => {
            setFollowingOnly(false)
            update({ league: 'all' })
          }}
          label="All"
          count={items.length}
        />
        {follows.set.size > 0 && (
          <Chip
            active={followingOnly}
            onClick={() => {
              setFollowingOnly(true)
              update({ league: 'all' })
            }}
            label="★ Following"
            count={items.filter((i) => follows.set.has(i.compId)).length}
          />
        )}
        {comps.map((c) => (
          <Chip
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

      <div className="no-scrollbar mt-3 flex items-center gap-x-5 gap-y-2 overflow-x-auto text-[13px] sm:flex-wrap sm:overflow-x-visible">
        <Segment
          label="Show"
          value={view.show}
          onChange={(v) => update({ show: v as FixtureView['show'] })}
          options={[
            ['all', 'All'],
            ['decisive', 'Clear pick'],
            ['close', 'Too close'],
          ]}
        />
        <Segment
          label="When"
          value={view.when}
          onChange={(v) => update({ when: v as FixtureView['when'] })}
          options={[
            ['all', 'Any time'],
            ['today', 'Today'],
            ['week', 'This week'],
          ]}
        />
        <Segment
          label="Sort"
          value={view.sort}
          onChange={(v) => update({ sort: v as FixtureView['sort'] })}
          options={[
            ['soon', 'Soonest'],
            ['confident', 'Most confident'],
          ]}
        />
      </div>

      {total === 0 ? (
        <p className="mt-8 text-mut">No fixtures match these filters. Try widening them.</p>
      ) : (
        <>
          <div className="mt-6 flex items-baseline justify-between text-xs uppercase tracking-wider text-mut">
            <span>
              {total} match{total === 1 ? '' : 'es'}
              {followingOnly
                ? ' · Following'
                : view.league !== 'all' && compById.get(view.league)
                  ? ` · ${compById.get(view.league)!.name}`
                  : ''}
            </span>
            {pages > 1 && <span>Page {page} of {pages}</span>}
          </div>

          <div
            key={`${view.league}-${view.show}-${view.when}-${view.sort}-${page}`}
            className="anim-stagger mt-3 grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))]"
          >
            {shown.map((f) => (
              <Card key={f.id} f={f} comp={compById.get(f.compId)} />
            ))}
          </div>

          {pages > 1 && (
            <Pager page={page} pages={pages} onGo={(p) => update({ page: p })} />
          )}
        </>
      )}
    </>
  )
}

function Chip({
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
  const base = `inline-flex shrink-0 items-center rounded-full border text-[13px] transition ${
    active ? 'border-home bg-home text-on-home' : 'border-bd bg-surface text-mut hover:text-ink'
  }`
  return (
    <span className={base}>
      <button onClick={onClick} className={`py-1.5 pl-3.5 ${onStar ? 'pr-1' : 'pr-3.5'} ${active ? 'font-semibold' : ''}`}>
        {label} <span className="opacity-60">{count}</span>
      </button>
      {onStar && (
        <button
          onClick={onStar}
          aria-label={starred ? `Unfollow ${label}` : `Follow ${label}`}
          title={starred ? 'Unfollow' : 'Follow'}
          className={`py-1.5 pr-3 pl-0.5 ${active ? 'text-on-home' : starred ? 'text-home' : 'opacity-50 hover:opacity-100'}`}
        >
          {starred ? '★' : '☆'}
        </button>
      )}
    </span>
  )
}

function Segment({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: [string, string][]
}) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="whitespace-nowrap text-[11px] uppercase tracking-wider text-mut">{label}</span>
      <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-bd">
        {options.map(([v, l], i) => (
          <button
            key={v}
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={`whitespace-nowrap px-2.5 py-1 text-[12px] transition ${i > 0 ? 'border-l border-bd' : ''} ${
              value === v ? 'bg-home font-semibold text-on-home' : 'bg-surface text-mut hover:text-ink'
            }`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  )
}

function Pager({ page, pages, onGo }: { page: number; pages: number; onGo: (p: number) => void }) {
  // Compact window of page numbers around the current page.
  const nums: number[] = []
  const from = Math.max(1, page - 2)
  const to = Math.min(pages, from + 4)
  for (let i = Math.max(1, to - 4); i <= to; i++) nums.push(i)
  return (
    <div className="mt-8 flex items-center justify-center gap-1.5">
      <PagerBtn disabled={page <= 1} onClick={() => onGo(page - 1)} label="Prev" />
      {nums.map((n) => (
        <button
          key={n}
          onClick={() => onGo(n)}
          aria-current={n === page ? 'page' : undefined}
          className={`min-w-9 rounded-lg border px-3 py-1.5 text-[13px] tabular-nums transition ${
            n === page ? 'border-home bg-home font-semibold text-on-home' : 'border-bd bg-surface text-mut hover:text-ink'
          }`}
        >
          {n}
        </button>
      ))}
      <PagerBtn disabled={page >= pages} onClick={() => onGo(page + 1)} label="Next" />
    </div>
  )
}

function PagerBtn({ disabled, onClick, label }: { disabled: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="rounded-lg border border-bd bg-surface px-3 py-1.5 text-[13px] text-mut transition enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
    >
      {label}
    </button>
  )
}

function Card({ f, comp }: { f: FixtureVM; comp?: CompVM }) {
  const when = new Date(f.iso)
  const date = when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
  const time = when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return (
    <Link
      href={`/match/${f.id}`}
      onClick={() => trackEvent('match_opened', { compId: f.compId })}
      className="flex flex-col gap-3 rounded-2xl border border-bd bg-bg p-[18px] transition hover:-translate-y-0.5 hover:border-home/50"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] uppercase tracking-[0.1em] text-mut">
        <span className="inline-flex items-center gap-1.5 normal-case tracking-normal">
          {comp && <TeamLogo src={comp.emblem ?? null} name={comp.name} size={15} />}
          <span className="truncate max-w-[150px]">{comp?.name ?? ''}</span>
        </span>
        <span className="whitespace-nowrap">{date} · {time}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[15px] font-semibold leading-snug">
        <span className="inline-flex items-center gap-1.5">
          <TeamLogo src={f.homeCrest} name={f.home} /> {f.home}
        </span>
        <span className="text-mut">vs</span>
        <span className="inline-flex items-center gap-1.5 text-away-ink">
          <TeamLogo src={f.awayCrest} name={f.away} /> {f.away}
        </span>
      </div>
      <ProbBar home={f.pHome} draw={f.pDraw} away={f.pAway} size="sm" />
      <div className="flex items-center justify-between text-xs text-mut">
        <span className="font-display text-ink">{leanText(f.leanName, f.leanP, f.leanKind)}</span>
        <span>O2.5 {pct(f.pOver)} · BTTS {pct(f.pBtts)}</span>
      </div>
      <p className="text-[12px] leading-snug text-mut">{f.leanWhy}</p>
      {comp?.lowConfidence && (
        <span className="inline-flex w-fit items-center rounded-full border border-away/40 bg-away/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-away-ink">
          low confidence
        </span>
      )}
    </Link>
  )
}
