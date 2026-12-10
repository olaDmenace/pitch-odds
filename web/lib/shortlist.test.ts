import { describe, expect, it } from 'vitest'
import { strongestCall, strongestCalls, type CallInput } from './shortlist'

const now = new Date('2026-12-10T08:00:00Z')
const fx = (id: number, hoursAhead: number, p: Partial<CallInput> = {}): CallInput => ({
  id,
  compId: 1,
  iso: new Date(now.getTime() + hoursAhead * 3_600_000).toISOString(),
  home: `Home${id}`,
  away: `Away${id}`,
  pHome: 0.4,
  pDraw: 0.3,
  pAway: 0.3,
  pOver: 0.5,
  pBtts: 0.5,
  ...p,
})

describe('strongestCall', () => {
  it('takes the most likely outcome across markets', () => {
    const c = strongestCall(fx(1, 2, { pOver: 0.28 }))
    expect([c.market, c.pick, c.label]).toEqual(['ou25', 'under', 'Under 2.5 goals'])
    expect(c.p).toBeCloseTo(0.72)
  })

  it('names the team on a 1X2 call and prefers it on a tie', () => {
    const c = strongestCall(fx(2, 2, { pHome: 0.6, pDraw: 0.2, pAway: 0.2, pOver: 0.6, pBtts: 0.4 }))
    expect([c.market, c.label]).toEqual(['1x2', 'Home2 to win'])
  })

  it('skips a market the model did not rate', () => {
    const c = strongestCall(fx(3, 2, { pHome: 0.5, pDraw: 0.25, pAway: 0.25, pOver: null, pBtts: null }))
    expect(c.market).toBe('1x2')
  })
})

describe('strongestCalls', () => {
  it('ranks by probability, one call per match, within the next 24 hours only', () => {
    const list = strongestCalls(
      [
        fx(1, 3, { pOver: 0.7 }),
        fx(2, 5, { pHome: 0.8, pDraw: 0.1, pAway: 0.1 }),
        fx(3, 30, { pHome: 0.95, pDraw: 0.03, pAway: 0.02 }), // tomorrow night: out
        fx(4, -1, { pHome: 0.9, pDraw: 0.05, pAway: 0.05 }), // already kicked off: out
      ],
      now
    )
    expect(list.map((c) => c.id)).toEqual([2, 1])
  })

  it('caps the list', () => {
    const many = Array.from({ length: 15 }, (_, i) => fx(i + 1, 2, { pOver: 0.6 + i * 0.01 }))
    expect(strongestCalls(many, now)).toHaveLength(10)
    expect(strongestCalls(many, now, 3).map((c) => c.id)).toEqual([15, 14, 13])
  })
})
