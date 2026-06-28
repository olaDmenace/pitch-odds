import { describe, expect, it } from 'vitest'
import { parseIds, serializeIds, toggleId } from './follows'

describe('parseIds', () => {
  it('keeps positive integers, dedupes, drops junk', () => {
    expect(parseIds('2021,2014,2021,abc,,0,-3')).toEqual([2021, 2014])
    expect(parseIds(null)).toEqual([])
    expect(parseIds('')).toEqual([])
  })
})

describe('serializeIds', () => {
  it('round-trips through parseIds', () => {
    expect(parseIds(serializeIds([2021, 2014]))).toEqual([2021, 2014])
  })
})

describe('toggleId', () => {
  it('adds when absent, removes when present', () => {
    expect(toggleId([2021], 2014)).toEqual([2021, 2014])
    expect(toggleId([2021, 2014], 2021)).toEqual([2014])
  })
})
