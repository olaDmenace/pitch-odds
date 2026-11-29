import { describe, expect, it } from 'vitest'
import { assess, decide, signatureOf, type HealthFacts } from './health'

const now = new Date('2026-11-29T12:10:00Z')
const healthy: HealthFacts = {
  dbReachable: true,
  lastModelRunAt: '2026-11-29T05:20:00Z',
  finishedRecently: 40,
  scoredRecently: 38,
  upcoming48h: 30,
}

describe('assess', () => {
  it('reports nothing when the pipeline is fresh', () => {
    expect(assess(healthy, now)).toEqual([])
  })

  it('reports only db_down when the database cannot be read', () => {
    const p = assess({ ...healthy, dbReachable: false, dbError: 'fetch failed' }, now)
    expect(p.map((x) => x.code)).toEqual(['db_down'])
    expect(p[0].detail).toContain('fetch failed')
  })

  it('flags predictions older than 30 hours, and a pipeline that never ran', () => {
    const old = assess({ ...healthy, lastModelRunAt: '2026-11-28T05:20:00Z' }, now)
    expect(old.map((x) => x.code)).toEqual(['predictions_stale'])
    expect(assess({ ...healthy, lastModelRunAt: '2026-11-28T07:00:00Z' }, now)).toEqual([])
    expect(assess({ ...healthy, lastModelRunAt: null }, now)[0].detail).toContain('never')
  })

  it('flags stalled scoring only when enough matches finished', () => {
    expect(assess({ ...healthy, scoredRecently: 0 }, now).map((x) => x.code)).toEqual(['scoring_stalled'])
    expect(assess({ ...healthy, finishedRecently: 3, scoredRecently: 0 }, now)).toEqual([])
  })
})

describe('decide', () => {
  const stale = assess({ ...healthy, lastModelRunAt: null }, now)

  it('alerts on a new problem and stays quiet while it is unchanged', () => {
    expect(decide(stale, null, now)).toBe('alert')
    const state = { signature: signatureOf(stale), alertedAt: '2026-11-29T10:00:00Z' }
    expect(decide(stale, state, now)).toBe('none')
  })

  it('re-alerts after 12 hours and when the problem changes', () => {
    const sig = signatureOf(stale)
    expect(decide(stale, { signature: sig, alertedAt: '2026-11-29T00:00:00Z' }, now)).toBe('alert')
    expect(decide(stale, { signature: 'scoring_stalled', alertedAt: '2026-11-29T11:00:00Z' }, now)).toBe('alert')
  })

  it('sends one recovery notice, then nothing', () => {
    expect(decide([], { signature: 'predictions_stale', alertedAt: '2026-11-29T00:00:00Z' }, now)).toBe('recovered')
    expect(decide([], null, now)).toBe('none')
  })

  it('with the database down, alerts on the six-hourly slots only', () => {
    const down = assess({ ...healthy, dbReachable: false }, now)
    expect(decide(down, null, new Date('2026-11-29T12:07:00Z'))).toBe('alert')
    expect(decide(down, null, new Date('2026-11-29T13:07:00Z'))).toBe('none')
  })
})
