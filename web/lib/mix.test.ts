import { describe, expect, it } from 'vitest'
import {
  defaultWindow,
  encodeSet,
  inWindow,
  mixCaption,
  parseSet,
  pickRandom,
  shareHref,
  windowFixtures,
  MAX_MIX,
} from './mix'

describe('parseSet', () => {
  it('keeps positive integers, dedupes, drops junk, caps at MAX_MIX', () => {
    expect(parseSet('538172-538180-538172-abc--0--12')).toEqual([538172, 538180, 12])
    expect(parseSet(Array.from({ length: 30 }, (_, i) => i + 1).join('-')).length).toBe(MAX_MIX)
    expect(parseSet('')).toEqual([])
  })
})

describe('encodeSet', () => {
  it('joins with dashes and caps at MAX_MIX', () => {
    expect(encodeSet([1, 2, 3])).toBe('1-2-3')
    expect(encodeSet(Array.from({ length: 30 }, (_, i) => i + 1)).split('-').length).toBe(MAX_MIX)
  })
})

describe('pickRandom', () => {
  it('returns min(n, len) items, all from the input', () => {
    const out = pickRandom([1, 2, 3, 4, 5], 3, () => 0)
    expect(out.length).toBe(3)
    out.forEach((x) => expect([1, 2, 3, 4, 5]).toContain(x))
  })
  it('never returns more than the pool', () => {
    expect(pickRandom([1, 2], 10, () => 0).length).toBe(2)
  })
})

describe('shareHref', () => {
  const url = 'https://pitchodds.app/mix/1-2'
  const cap = 'My PitchOdds Mix'
  it('builds well-formed intent URLs', () => {
    expect(shareHref('x', url, cap)).toBe(
      `https://x.com/intent/post?text=${encodeURIComponent(cap)}&url=${encodeURIComponent(url)}`
    )
    expect(shareHref('facebook', url, cap)).toBe(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`
    )
    expect(shareHref('whatsapp', url, cap)).toBe(
      `https://wa.me/?text=${encodeURIComponent(cap + ' ' + url)}`
    )
  })
})

describe('mix windows', () => {
  // 2024-01-01 was a Monday, so Jan 3 = Wednesday, Jan 6/7 = the coming Sat/Sun. Midday local.
  const now = new Date(2024, 0, 3, 12, 0)
  const iso = (y: number, mo: number, d: number, h: number) => new Date(y, mo, d, h, 0).toISOString()
  const earlierToday = iso(2024, 0, 3, 9) // today but already kicked off
  const today = iso(2024, 0, 3, 18)
  const tomorrow = iso(2024, 0, 4, 15)
  const sat = iso(2024, 0, 6, 15)
  const sun = iso(2024, 0, 7, 15)
  const within7 = iso(2024, 0, 9, 15)
  const far = iso(2024, 1, 1, 15)

  it('today excludes already-kicked-off and other days', () => {
    expect(inWindow(today, 'today', now)).toBe(true)
    expect(inWindow(earlierToday, 'today', now)).toBe(false)
    expect(inWindow(tomorrow, 'today', now)).toBe(false)
  })

  it('tomorrow is the next calendar day only', () => {
    expect(inWindow(tomorrow, 'tomorrow', now)).toBe(true)
    expect(inWindow(today, 'tomorrow', now)).toBe(false)
  })

  it('weekend covers the coming Saturday and Sunday', () => {
    expect(inWindow(sat, 'weekend', now)).toBe(true)
    expect(inWindow(sun, 'weekend', now)).toBe(true)
    expect(inWindow(today, 'weekend', now)).toBe(false)
    expect(inWindow(far, 'weekend', now)).toBe(false)
  })

  it('week spans the next 7 days; all admits everything', () => {
    expect(inWindow(within7, 'week', now)).toBe(true)
    expect(inWindow(far, 'week', now)).toBe(false)
    expect(inWindow(far, 'all', now)).toBe(true)
  })

  it('windowFixtures filters the pool', () => {
    const pool = [earlierToday, today, tomorrow, sat, far].map((s, i) => ({ id: i, iso: s }))
    expect(windowFixtures(pool, 'today', now).map((f) => f.iso)).toEqual([today])
    expect(windowFixtures(pool, 'all', now).length).toBe(5)
  })

  it('defaultWindow picks the narrowest window with enough matches', () => {
    const twoToday = [today, iso(2024, 0, 3, 20)].map((s, i) => ({ id: i, iso: s }))
    expect(defaultWindow(twoToday, now)).toBe('today')
    expect(defaultWindow([{ iso: far }], now)).toBe('all')
  })
})

describe('mixCaption', () => {
  it('pluralises, carries the disclaimer, and uses no tipster language', () => {
    expect(mixCaption(1)).toMatch(/1 match\b/)
    expect(mixCaption(5)).toMatch(/5 matches/)
    expect(mixCaption(5)).toContain('not betting advice') // the disclaimer is required
    // No promotional/tipster terms (the disclaimer's "betting" and the brand "PitchOdds" are fine).
    expect(mixCaption(5).toLowerCase()).not.toMatch(/\btips?\b|\bacca\b|\bstake\b|\bbest bets?\b|\bback the\b/)
  })
})
