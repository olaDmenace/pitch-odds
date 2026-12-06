// Run from the repo root:  node --test supabase/functions/live-tick/daily.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HEAL_MAX_PER_DAY, nextHealState, shouldHealDaily } from './daily.ts'

const at = (iso: string) => new Date(iso)

test('never heals when the daily run already happened', () => {
  assert.equal(shouldHealDaily(at('2026-12-06T14:00:00Z'), true, null), false)
})

test('waits until 08:00 UTC, so a late cron still gets its chance', () => {
  assert.equal(shouldHealDaily(at('2026-12-06T07:59:00Z'), false, null), false)
  assert.equal(shouldHealDaily(at('2026-12-06T08:00:00Z'), false, null), true)
})

test('one dispatch an hour', () => {
  const state = nextHealState(at('2026-12-06T08:00:00Z'), null)
  assert.deepEqual(state, { day: '2026-12-06', count: 1, last: '2026-12-06T08:00:00.000Z' })
  assert.equal(shouldHealDaily(at('2026-12-06T08:55:00Z'), false, state), false)
  assert.equal(shouldHealDaily(at('2026-12-06T09:00:00Z'), false, state), true)
})

test('gives up after the daily cap, and starts fresh the next day', () => {
  let state = null
  for (let h = 8; h < 8 + HEAL_MAX_PER_DAY; h++) {
    const now = at(`2026-12-06T${String(h).padStart(2, '0')}:00:00Z`)
    assert.equal(shouldHealDaily(now, false, state), true)
    state = nextHealState(now, state)
  }
  assert.equal(shouldHealDaily(at('2026-12-06T20:00:00Z'), false, state), false)
  assert.equal(shouldHealDaily(at('2026-12-07T08:00:00Z'), false, state), true)
  assert.equal(nextHealState(at('2026-12-07T08:00:00Z'), state).count, 1)
})
