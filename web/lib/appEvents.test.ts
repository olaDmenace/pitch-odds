import { describe, expect, it } from 'vitest'
import { cleanMeta, cleanScreen, isAppEvent } from './appEvents'

describe('app events', () => {
  it('accepts only listed events', () => {
    expect(isAppEvent('screen')).toBe(true)
    expect(isAppEvent('buy_tap')).toBe(true)
    expect(isAppEvent('page_view')).toBe(false)
    expect(isAppEvent('')).toBe(false)
  })

  it('keeps route names and drops anything carrying an id or free text', () => {
    expect(cleanScreen('/slips')).toBe('/slips')
    expect(cleanScreen('/match')).toBe('/match')
    expect(cleanScreen('/match/537012')).toBeNull()
    expect(cleanScreen('slips')).toBeNull()
    expect(cleanScreen('/a b')).toBeNull()
    expect(cleanScreen(7)).toBeNull()
  })

  it('keeps short labels, numbers and booleans in the event bag', () => {
    expect(cleanMeta({ what: 'mix_size', size: 5, ok: true })).toEqual({
      what: 'mix_size',
      size: 5,
      ok: true,
    })
  })

  it('drops free text, nested values and odd keys', () => {
    expect(cleanMeta({ q: 'arsenal v chelsea' })).toBeNull()
    expect(cleanMeta({ what: { a: 1 } })).toBeNull()
    expect(cleanMeta({ 'Bad-Key': 'x' })).toBeNull()
    expect(cleanMeta({ email: 'a@b.co' })).toBeNull()
    expect(cleanMeta(null)).toBeNull()
    expect(cleanMeta(['a'])).toBeNull()
  })

  it('keeps at most six fields', () => {
    const many = Object.fromEntries('abcdefgh'.split('').map((k, i) => [k, i]))
    expect(Object.keys(cleanMeta(many) ?? {})).toHaveLength(6)
  })
})
