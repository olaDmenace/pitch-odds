import { describe, expect, it } from 'vitest'
import { encodeSet, mixCaption, parseSet, pickRandom, shareHref, MAX_MIX } from './mix'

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

describe('mixCaption', () => {
  it('pluralises, carries the disclaimer, and uses no tipster language', () => {
    expect(mixCaption(1)).toMatch(/1 match\b/)
    expect(mixCaption(5)).toMatch(/5 matches/)
    expect(mixCaption(5)).toContain('not betting advice') // the disclaimer is required
    // No promotional/tipster terms (the disclaimer's "betting" and the brand "PitchOdds" are fine).
    expect(mixCaption(5).toLowerCase()).not.toMatch(/\btips?\b|\bacca\b|\bstake\b|\bbest bets?\b|\bback the\b/)
  })
})
