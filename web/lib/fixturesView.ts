import type { FixtureVM } from './fixtures'

// Pure filter / sort / paginate for the fixtures board. Kept out of the component so it's unit
// tested and the client component stays a thin wrapper over URL state.

export const PAGE_SIZE = 24

export type LeagueFilter = number | 'all'
export type ShowFilter = 'all' | 'decisive' | 'close'
export type WhenFilter = 'all' | 'today' | 'week'
export type SortKey = 'soon' | 'confident'

export type FixtureView = {
  league: LeagueFilter
  show: ShowFilter
  when: WhenFilter
  sort: SortKey
  page: number
}

export const DEFAULT_VIEW: FixtureView = {
  league: 'all',
  show: 'all',
  when: 'all',
  sort: 'soon',
  page: 1,
}

// Read a view from a URL query accessor (searchParams.get), falling back to defaults.
export function parseView(get: (key: string) => string | null): FixtureView {
  const league = get('league')
  const show = get('show')
  const when = get('when')
  const sort = get('sort')
  const page = get('page')
  return {
    league: league && /^\d+$/.test(league) ? Number(league) : 'all',
    show: show === 'decisive' || show === 'close' ? show : 'all',
    when: when === 'today' || when === 'week' ? when : 'all',
    sort: sort === 'confident' ? 'confident' : 'soon',
    page: page && /^\d+$/.test(page) ? Math.max(1, Number(page)) : 1,
  }
}

const topProb = (f: FixtureVM): number => Math.max(f.pHome, f.pDraw, f.pAway)

function sameDay(iso: string, now: Date): boolean {
  const d = new Date(iso)
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  )
}

// Upcoming fixtures are all in the future, so a 7-day window only needs an upper bound.
const withinWeek = (iso: string, now: Date): boolean =>
  new Date(iso).getTime() <= now.getTime() + 7 * 86_400_000

export function filterAndSort(items: FixtureVM[], v: FixtureView, now: Date): FixtureVM[] {
  let out = items
  if (v.league !== 'all') out = out.filter((f) => f.compId === v.league)
  if (v.show === 'decisive') out = out.filter((f) => f.leanKind === 'team')
  else if (v.show === 'close') out = out.filter((f) => f.leanKind !== 'team')
  if (v.when === 'today') out = out.filter((f) => sameDay(f.iso, now))
  else if (v.when === 'week') out = out.filter((f) => withinWeek(f.iso, now))
  return [...out].sort((a, b) =>
    v.sort === 'confident' ? topProb(b) - topProb(a) : a.iso.localeCompare(b.iso),
  )
}

export const pageCount = (total: number): number => Math.max(1, Math.ceil(total / PAGE_SIZE))

export function pageSlice<T>(items: T[], page: number): T[] {
  const clamped = Math.min(Math.max(1, page), pageCount(items.length))
  const start = (clamped - 1) * PAGE_SIZE
  return items.slice(start, start + PAGE_SIZE)
}
