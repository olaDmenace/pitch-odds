import { describe, expect, it } from 'vitest'
import type { FixtureVM } from './fixtures'
import {
  DEFAULT_VIEW,
  filterAndSort,
  PAGE_SIZE,
  pageCount,
  pageSlice,
  parseView,
  type FixtureView,
} from './fixturesView'

function fx(over: Partial<FixtureVM> & { id: number }): FixtureVM {
  return {
    compId: 2021,
    iso: '2026-07-01T12:00:00Z',
    home: 'H',
    away: 'A',
    homeCrest: null,
    awayCrest: null,
    leanName: 'H',
    leanP: 0.5,
    leanKind: 'team',
    leanWhy: '',
    pHome: 0.5,
    pDraw: 0.3,
    pAway: 0.2,
    pOver: 0.5,
    pBtts: 0.5,
    ...over,
  }
}

const view = (over: Partial<FixtureView> = {}): FixtureView => ({ ...DEFAULT_VIEW, ...over })

describe('parseView', () => {
  it('defaults when params are absent or invalid', () => {
    expect(parseView(() => null)).toEqual(DEFAULT_VIEW)
    const bad = { league: 'xx', show: 'nope', when: 'year', sort: 'random', page: '-3' }
    expect(parseView((k) => (bad as Record<string, string>)[k])).toEqual(DEFAULT_VIEW)
  })

  it('reads valid params', () => {
    const p = { league: '2021', show: 'decisive', when: 'today', sort: 'confident', page: '3' }
    expect(parseView((k) => (p as Record<string, string>)[k])).toEqual({
      league: 2021,
      show: 'decisive',
      when: 'today',
      sort: 'confident',
      page: 3,
    })
  })
})

describe('filterAndSort', () => {
  const now = new Date('2026-07-01T09:00:00Z')
  const items = [
    fx({ id: 1, compId: 2021, iso: '2026-07-01T18:00:00Z', leanKind: 'team', pHome: 0.7 }),
    fx({ id: 2, compId: 2014, iso: '2026-07-03T18:00:00Z', leanKind: 'tight', pHome: 0.4, pDraw: 0.36 }),
    fx({ id: 3, compId: 2021, iso: '2026-07-20T18:00:00Z', leanKind: 'team', pHome: 0.55 }),
  ]

  it('filters by league', () => {
    expect(filterAndSort(items, view({ league: 2021 }), now).map((f) => f.id)).toEqual([1, 3])
  })

  it('filters decisive vs too-close', () => {
    expect(filterAndSort(items, view({ show: 'decisive' }), now).map((f) => f.id)).toEqual([1, 3])
    expect(filterAndSort(items, view({ show: 'close' }), now).map((f) => f.id)).toEqual([2])
  })

  it('filters by date window', () => {
    expect(filterAndSort(items, view({ when: 'today' }), now).map((f) => f.id)).toEqual([1])
    expect(filterAndSort(items, view({ when: 'week' }), now).map((f) => f.id)).toEqual([1, 2])
  })

  it('sorts by soonest (default) or by confidence', () => {
    expect(filterAndSort(items, view(), now).map((f) => f.id)).toEqual([1, 2, 3])
    // confidence = top probability desc: id1 (0.7), id3 (0.55), id2 (0.4)
    expect(filterAndSort(items, view({ sort: 'confident' }), now).map((f) => f.id)).toEqual([1, 3, 2])
  })
})

describe('pagination', () => {
  const many = Array.from({ length: PAGE_SIZE * 2 + 5 }, (_, i) => fx({ id: i }))

  it('counts pages', () => {
    expect(pageCount(0)).toBe(1)
    expect(pageCount(PAGE_SIZE)).toBe(1)
    expect(pageCount(PAGE_SIZE + 1)).toBe(2)
    expect(pageCount(many.length)).toBe(3)
  })

  it('slices a page and clamps out-of-range pages', () => {
    expect(pageSlice(many, 1)).toHaveLength(PAGE_SIZE)
    expect(pageSlice(many, 3)).toHaveLength(5)
    expect(pageSlice(many, 99).map((f) => f.id)).toEqual(pageSlice(many, 3).map((f) => f.id))
    expect(pageSlice(many, 0)[0].id).toBe(0)
  })
})
