import { describe, expect, it } from 'vitest'
import { isTrackable } from './trackEvents'

describe('isTrackable', () => {
  it('accepts the known events', () => {
    expect(isTrackable('page_view')).toBe(true)
    expect(isTrackable('match_opened')).toBe(true)
    expect(isTrackable('follow_toggled')).toBe(true)
    expect(isTrackable('filter_changed')).toBe(true)
  })

  it('rejects anything else', () => {
    expect(isTrackable('')).toBe(false)
    expect(isTrackable('drop_table')).toBe(false)
    expect(isTrackable('PAGE_VIEW')).toBe(false)
  })
})
