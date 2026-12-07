// Parity with the Python originals, against the shared fixture. Run from the repo root:
//   node --test supabase/functions/live-tick/postmatch.test.ts
// (Node 22.6+ strips the types; `deno test --allow-read` works too.)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  legIsVoid,
  legResult,
  resettlePatch,
  scorePrediction,
  standingPrediction,
  voidIds,
  type Pred,
} from './postmatch.ts'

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
    const voided = new Set<number>(c.void ?? [])
    assert.deepEqual(resettlePatch(c.slip, results, voided), c.expected, `slip ${c.slip.id}`)
  }
})

test('voiding matches the Python fixture', () => {
  assert.ok(fixture.voiding.length > 20)
  for (const c of fixture.voiding) {
    assert.equal(legIsVoid(c.leg, c.match ?? undefined, new Date(c.now)), c.expected, JSON.stringify(c))
  }
})

// The ticket that led here (2026-12-06): three legs won, the fourth match was postponed. The
// leg is void and the slip is a win at the odds of the three that were played.
test('a postponed last leg voids and the slip wins at reduced odds', () => {
  const leg = (match_id: number, book_odds: number, result: string) => ({
    match_id,
    market: 'btts',
    pick: 'yes',
    model_p: 0.6,
    book_odds,
    utc_date: '2026-12-06T15:45:00+00:00',
    result,
  })
  const slip = {
    id: 1,
    status: 'pending',
    legs: [leg(1, 1.51, 'won'), leg(2, 1.42, 'won'), leg(3, 1.54, 'won'), leg(4, 1.54, 'pending')],
  }
  const matches = new Map([[4, { status: 'POSTPONED', utc_date: '2026-12-06T00:00:00+00:00' }]])
  const voided = voidIds(slip.legs, matches, new Date('2026-12-07T08:00:00Z'))
  const patch = resettlePatch(slip, new Map(), voided)
  assert.equal(patch?.status, 'won')
  assert.equal(patch?.legs_won, 3)
  assert.equal(patch?.combined_odds, 3.3)
  assert.equal(patch?.legs[3].result, 'void')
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
