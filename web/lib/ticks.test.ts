import { describe, expect, it } from 'vitest'
import { filledTicks, pctInt, splitTicks } from './ticks'

describe('filledTicks', () => {
  it('rounds to the nearest tick', () => {
    expect(filledTicks(0.61, 30)).toBe(18)
    expect(filledTicks(0.5, 20)).toBe(10)
  })
  it('clamps out-of-range and non-finite values', () => {
    expect(filledTicks(1.4, 30)).toBe(30)
    expect(filledTicks(-0.2, 30)).toBe(0)
    expect(filledTicks(Number.NaN, 30)).toBe(0)
  })
  it('never hides a non-zero value', () => {
    expect(filledTicks(0.004, 30)).toBe(1)
    expect(filledTicks(0, 30)).toBe(0)
  })
})

describe('splitTicks', () => {
  it('always adds up to the total', () => {
    const cases = [
      [0.58, 0.23, 0.19],
      [0.334, 0.333, 0.333],
      [0.9, 0.07, 0.03],
      [0.41, 0.3, 0.29],
    ]
    for (const parts of cases) {
      expect(splitTicks(parts, 30).reduce((a, b) => a + b, 0)).toBe(30)
    }
  })
  it('is proportional', () => {
    expect(splitTicks([0.5, 0.25, 0.25], 20)).toEqual([10, 5, 5])
  })
  it('keeps a tick for every non-zero part', () => {
    const out = splitTicks([0.97, 0.02, 0.01], 30)
    expect(out.every((n) => n >= 1)).toBe(true)
    expect(out.reduce((a, b) => a + b, 0)).toBe(30)
  })
  it('handles an all-zero input', () => {
    expect(splitTicks([0, 0, 0], 30)).toEqual([0, 0, 0])
  })
})

describe('pctInt', () => {
  it('formats whole percents', () => {
    expect(pctInt(0.714)).toBe(71)
    expect(pctInt(2)).toBe(100)
  })
})
