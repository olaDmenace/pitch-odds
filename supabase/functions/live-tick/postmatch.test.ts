// Parity with the Python originals, against the shared fixture. Run from the repo root:
//   node --test supabase/functions/live-tick/postmatch.test.ts
// (Node 22.6+ strips the types; `deno test --allow-read` works too.)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { legResult, resettlePatch, scorePrediction, standingPrediction, type Pred } from './postmatch.ts'

const fixture = JSON.parse(
  readFileSync(new URL('../../../model/tests/fixtures/postmatch_parity.json', import.meta.url), 'utf8')
)

test('scoring matches the Python fixture', () => {
  assert.ok(fixture.scoring.length > 20)
  for (const c of fixture.scoring) {
    const got = scorePrediction(c.pred, c.home_goals, c.away_goals) as Record<string, unknown>
    for (const [k, want] of Object.entries(c.expected)) {
      if (typeof want === 'number' && typeof got[k] === 'number') {
        assert.ok(Math.abs((got[k] as number) - want) < 1e-12, `${k}: ${got[k]} vs ${want}`)
      } else assert.equal(got[k], want, k)
    }
  }
})

test('slip settlement matches the Python fixture', () => {
  assert.ok(fixture.slips.length > 20)
  for (const c of fixture.slips) {
    const results = new Map<number, [number, number]>(
      Object.entries(c.results).map(([id, s]) => [Number(id), s as [number, number]])
    )
    assert.deepEqual(resettlePatch(c.slip, results), c.expected, `slip ${c.slip.id}`)
  }
})

// The bug report that led here: a 3-2 game is a winning "both teams to score" leg and a
// losing "under 2.5" leg. They are different markets and must never be confused.
test('a 3-2 game wins BTTS yes and loses under 2.5', () => {
  const leg = (market: string, pick: string) => ({ match_id: 1, market, pick })
  assert.equal(legResult(leg('btts', 'yes'), 3, 2), 'won')
  assert.equal(legResult(leg('ou25', 'under'), 3, 2), 'lost')
  assert.equal(legResult(leg('ou25', 'over'), 0, 4), 'won')
  assert.equal(legResult(leg('ou25', 'under'), 1, 1), 'won')
})

test('only a fresh pre-kickoff prediction is scored', () => {
  const p = (created_at: string, model_run_id: number) => ({ created_at, model_run_id }) as Pred
  const kickoff = '2026-11-29T17:00:00+00:00'
  const preds = [
    p('2026-11-29T18:00:00+00:00', 4), // after kickoff: never
    p('2026-11-28T21:33:00+00:00', 3),
    p('2026-11-27T09:00:00+00:00', 2),
    p('2026-11-01T09:00:00+00:00', 1),
  ]
  assert.equal(standingPrediction(preds, kickoff)?.model_run_id, 3)
  assert.equal(standingPrediction([preds[3]], kickoff), null) // 28 days old: a no-call
  assert.equal(standingPrediction([preds[0]], kickoff), null)
})
