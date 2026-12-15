// Run from the repo root:  node --test supabase/functions/live-tick/weekly.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DIGEST_MAX_PER_WEEK,
  digestWeek,
  nextDispatchState,
  shouldDispatchDigest,
} from './weekly.ts'

const at = (iso: string) => new Date(iso)

test('a week is named by its Monday, across a year end too', () => {
  assert.equal(digestWeek(at('2026-12-21T00:00:00Z')), '2026-12-21')
  assert.equal(digestWeek(at('2026-12-27T23:59:00Z')), '2026-12-21')
  assert.equal(digestWeek(at('2027-01-01T12:00:00Z')), '2026-12-28')
})

test('only on Monday, from 08:00 UTC', () => {
  assert.equal(shouldDispatchDigest(at('2026-12-21T07:59:00Z'), null, null), false)
  assert.equal(shouldDispatchDigest(at('2026-12-21T08:00:00Z'), null, null), true)
  assert.equal(shouldDispatchDigest(at('2026-12-22T08:00:00Z'), null, null), false)
  assert.equal(shouldDispatchDigest(at('2026-12-20T08:00:00Z'), null, null), false)
})

test('never once the week is claimed; last week does not count', () => {
  const now = at('2026-12-21T08:05:00Z')
  assert.equal(shouldDispatchDigest(now, { week: '2026-12-21' }, null), false)
  assert.equal(shouldDispatchDigest(now, { week: '2026-12-14' }, null), true)
})

test('retries hourly up to the cap, and starts fresh the next week', () => {
  let state = null
  for (let h = 8; h < 8 + DIGEST_MAX_PER_WEEK; h++) {
    const now = at(`2026-12-21T${String(h).padStart(2, '0')}:00:00Z`)
    assert.equal(shouldDispatchDigest(now, null, state), true)
    state = nextDispatchState(now, state)
    assert.equal(shouldDispatchDigest(new Date(now.getTime() + 55 * 60_000), null, state), false)
  }
  assert.equal(shouldDispatchDigest(at('2026-12-21T20:00:00Z'), null, state), false)
  assert.equal(shouldDispatchDigest(at('2026-12-28T08:00:00Z'), null, state), true)
})
