// What happens to our own record once a match has finished: every prediction is scored and
// every slip is settled. This used to run only in GitHub Actions (score_predictions.py and
// build_slips.py settle), so a GitHub outage froze the public record while matches kept
// finishing. It now runs on the same Supabase clock that closes the matches.
//
// THE MATHS EXISTS TWICE - CHANGE ONE, CHANGE THE OTHER:
//   legResult / legIsVoid / voidIds / liveTerms / settleSlip / resettlePatch
//                                           <->  model/src/pitchodds/slips.py
//   lean1x2 / scorePrediction               <->  model/src/pitchodds/eval/scoring.py (+ metrics.py)
// model/tests/fixtures/postmatch_parity.json holds cases both sides must reproduce:
// model/tests/test_postmatch_parity.py checks Python, postmatch.test.ts checks this file.
//
// Everything above runPostMatch is pure (no network, no Deno globals) so it can be tested.

export type Leg = {
  match_id: number
  market: string
  pick: string
  result?: string
  [k: string]: unknown
}
export type Results = Map<number, [number, number]>

/** 'won' or 'lost' for a leg whose match has finished. Port of slips.leg_result. */
export function legResult(leg: Leg, homeGoals: number, awayGoals: number): 'won' | 'lost' {
  if (leg.market === '1x2') {
    const outcome = homeGoals > awayGoals ? 'home' : awayGoals > homeGoals ? 'away' : 'draw'
    return leg.pick === outcome ? 'won' : 'lost'
  }
  if (leg.market === 'btts') {
    const both = homeGoals > 0 && awayGoals > 0
    return (leg.pick === 'yes' ? both : !both) ? 'won' : 'lost'
  }
  const total = homeGoals + awayGoals
  return (leg.pick === 'over' ? total >= 3 : total <= 2) ? 'won' : 'lost'
}

// A leg whose match is not played is VOID: it drops out and the slip settles on the legs that
// were played, at the product of their odds. The rule and its reasons are in slips.py above
// leg_is_void; these are the same constants.
export const VOID_STATUSES = new Set(['POSTPONED', 'CANCELLED', 'AWARDED'])
export const VOID_AFTER_HOURS = 24
export type MatchInfo = { status?: string | null; utc_date?: string | null }

/** Port of slips.leg_is_void. */
export function legIsVoid(leg: Leg, match: MatchInfo | undefined, now: Date): boolean {
  if (!match) return false
  if (match.status && VOID_STATUSES.has(match.status)) return true
  if (!leg.utc_date) return false
  const deadline = new Date(String(leg.utc_date)).getTime() + VOID_AFTER_HOURS * 3_600_000
  if (match.utc_date && new Date(match.utc_date).getTime() > deadline) return true
  return match.status === 'SUSPENDED' && now.getTime() >= deadline
}

/** Port of slips.void_ids. */
export function voidIds(legs: Leg[], matches: Map<number, MatchInfo>, now: Date): Set<number> {
  return new Set(legs.filter((l) => legIsVoid(l, matches.get(l.match_id), now)).map((l) => l.match_id))
}

/** Port of slips.live_terms: [combined odds, model probability] over the legs that are not void. */
export function liveTerms(legs: Leg[]): [number, number] {
  let odds = 1
  let prob = 1
  for (const leg of legs) {
    if (leg.result === 'void') continue
    odds *= Number(leg.book_odds)
    prob *= Number(leg.model_p)
  }
  return [Number(odds.toFixed(2)), Number(prob.toFixed(4))]
}

/**
 * Port of slips.settle_slip: one lost leg loses the slip; it stays pending until every leg is
 * resolved; then won if any leg was played (and all played legs won), void if none was.
 */
export function settleSlip(
  legs: Leg[],
  results: Results,
  voided: Set<number> = new Set()
): { status: 'won' | 'lost' | 'pending' | 'void'; legs: Leg[]; won: number } {
  const settled: Leg[] = []
  let lost = false
  let won = 0
  let pending = 0
  for (const leg of legs) {
    const prior = leg.result ?? 'pending'
    const res = results.get(leg.match_id)
    const r = prior === 'void' || voided.has(leg.match_id) ? 'void' : res ? legResult(leg, res[0], res[1]) : prior
    settled.push({ ...leg, result: r })
    if (r === 'pending') pending += 1
    else if (r === 'won') won += 1
    else if (r === 'lost') lost = true
  }
  const status = lost ? 'lost' : pending > 0 ? 'pending' : won > 0 ? 'won' : 'void'
  return { status, legs: settled, won }
}

export type SlipRow = { id: number; status: string; legs: Leg[] }
export type SlipPatch = {
  legs: Leg[]
  legs_won: number
  status?: string
  combined_odds?: number
  model_prob?: number
}

/**
 * Port of slips.resettle_patch: the update a slip needs, or null when nothing changed. A
 * published verdict is never rewritten - an already-settled slip only gets its leg detail
 * and legs_won backfilled. A slip still open when a leg went void also gets its combined odds
 * and model probability restated over the legs that were played.
 */
export function resettlePatch(slip: SlipRow, results: Results, voided: Set<number> = new Set()): SlipPatch | null {
  const { status, legs, won } = settleSlip(slip.legs, results, voided)
  const was = slip.status ?? 'pending'
  const same =
    legs.length === slip.legs.length &&
    legs.every((l, i) => (slip.legs[i].result ?? null) === (l.result ?? null) && 'result' in slip.legs[i])
  if (same && (status === was || was !== 'pending')) return null
  const patch: SlipPatch = { legs, legs_won: won }
  if (was === 'pending') {
    if (status !== 'pending') patch.status = status
    if (legs.some((l) => l.result === 'void')) [patch.combined_odds, patch.model_prob] = liveTerms(legs)
  }
  return patch
}

// ---------------------------------------------------------------- scoring

const SIDES = ['home', 'draw', 'away'] as const
// MUST match scoring._TIGHT_GAP and web/lib/format.ts TIGHT_GAP.
const TIGHT_GAP = 0.06
const EPS = 1e-15

export type Pred = {
  match_id: number
  model_run_id: number
  created_at: string
  p_home: number
  p_draw: number
  p_away: number
  p_over_25: number
  p_btts_yes: number
  top_scores?: { home: number; away: number; prob: number }[] | null
}

/** The 1X2 call we display. Port of scoring.lean_1x2 (a stable sort, like Python's). */
export function lean1x2(pHome: number, pDraw: number, pAway: number): [string, 'team' | 'draw' | 'tight'] {
  const ranked = SIDES.map((s, i) => [s, [pHome, pDraw, pAway][i]] as [string, number]).sort(
    (a, b) => b[1] - a[1]
  )
  const [topSide, topP] = ranked[0]
  if (topP - ranked[1][1] < TIGHT_GAP) return [topSide, 'tight']
  return [topSide, topSide === 'draw' ? 'draw' : 'team']
}

const brier = (f: number[], idx: number) => f.reduce((a, p, i) => a + (p - (i === idx ? 1 : 0)) ** 2, 0)

function rps(f: number[], idx: number): number {
  let cumF = 0
  let cumO = 0
  let total = 0
  for (let i = 0; i < f.length - 1; i++) {
    cumF += f[i]
    cumO += i === idx ? 1 : 0
    total += (cumF - cumO) ** 2
  }
  return total / (f.length - 1)
}

/** Port of scoring.score_prediction. */
export function scorePrediction(pred: Pred, homeGoals: number, awayGoals: number) {
  const idx = homeGoals > awayGoals ? 0 : homeGoals === awayGoals ? 1 : 2
  const f = [pred.p_home, pred.p_draw, pred.p_away]
  const overIdx = homeGoals + awayGoals >= 3 ? 0 : 1
  const bttsIdx = homeGoals >= 1 && awayGoals >= 1 ? 0 : 1
  const [side, kind] = lean1x2(pred.p_home, pred.p_draw, pred.p_away)
  const actual = SIDES[idx]
  const hit = kind === 'team' ? actual === side : actual === 'draw'

  const top = pred.top_scores && pred.top_scores.length > 0 ? pred.top_scores : null
  const is = (s: { home: number; away: number }) =>
    Math.trunc(Number(s.home)) === homeGoals && Math.trunc(Number(s.away)) === awayGoals
  return {
    outcome_1x2: actual,
    rps: rps(f, idx),
    brier_1x2: brier(f, idx),
    brier_over25: brier([pred.p_over_25, 1 - pred.p_over_25], overIdx),
    brier_btts: brier([pred.p_btts_yes, 1 - pred.p_btts_yes], bttsIdx),
    logloss_1x2: -Math.log(Math.max(f[idx], EPS)),
    hit_1x2: hit,
    top_score_hit: top ? is(top[0]) : null,
    top3_score_hit: top ? top.slice(0, 3).some(is) : null,
    p_top_score: top ? Number(top[0].prob) : null,
  }
}

// Same limit as score_predictions.MAX_PREDICTION_AGE: a prediction older than this at kickoff
// was never refreshed and never shown on a working site, so the match is a no-call.
export const MAX_PREDICTION_AGE_MS = 7 * 86_400_000

/** The prediction standing at kickoff: the latest one written before it, and not stale. */
export function standingPrediction(preds: Pred[], kickoffIso: string): Pred | null {
  const kickoff = new Date(kickoffIso).getTime()
  let best: Pred | null = null
  let bestAt = -Infinity
  for (const p of preds) {
    const at = new Date(p.created_at).getTime()
    if (at >= kickoff || kickoff - at > MAX_PREDICTION_AGE_MS) continue
    if (at > bestAt) {
      best = p
      bestAt = at
    }
  }
  return best
}

// ---------------------------------------------------------------- the run

export type Db = {
  select<T>(path: string): Promise<T[]>
  patch(path: string, body: unknown): Promise<void>
  upsert(table: string, onConflict: string, rows: unknown[]): Promise<void>
}

type Finished = {
  id: number
  competition_id: number
  utc_date: string
  home_goals: number | null
  away_goals: number | null
}

// Only matches that kicked off this recently are checked for a missing score. Anything older
// that is still unscored is either a no-call or work for score_predictions.py, which scans
// the whole table.
const SCORE_LOOKBACK_MS = 4 * 86_400_000
const CHUNK = 40

async function scoreFinished(db: Db, now: Date, log: string[]): Promise<void> {
  const since = new Date(now.getTime() - SCORE_LOOKBACK_MS).toISOString()
  const finished = (
    await db.select<Finished>(
      `matches?select=id,competition_id,utc_date,home_goals,away_goals&status=eq.FINISHED&utc_date=gte.${since}&order=id&limit=1000`
    )
  ).filter((m) => m.home_goals != null && m.away_goals != null)
  if (finished.length === 0) return

  const rows: Record<string, unknown>[] = []
  for (let i = 0; i < finished.length; i += CHUNK) {
    const chunk = finished.slice(i, i + CHUNK)
    const ids = chunk.map((m) => m.id).join(',')
    const scored = new Set(
      (await db.select<{ match_id: number }>(`prediction_scores?select=match_id&match_id=in.(${ids})&limit=1000`)).map(
        (r) => r.match_id
      )
    )
    const todo = chunk.filter((m) => !scored.has(m.id))
    if (todo.length === 0) continue
    // Nothing older than the staleness limit before the earliest kickoff can be chosen, so it
    // is not fetched: predictions are rewritten daily and the table is large.
    const earliest = Math.min(...todo.map((m) => new Date(m.utc_date).getTime()))
    const from = new Date(earliest - MAX_PREDICTION_AGE_MS).toISOString()
    const preds = await db.select<Pred>(
      `predictions?select=match_id,model_run_id,created_at,p_home,p_draw,p_away,p_over_25,p_btts_yes,top_scores&match_id=in.(${todo
        .map((m) => m.id)
        .join(',')})&created_at=gte.${from}&order=created_at.desc&limit=1000`
    )
    const byMatch = new Map<number, Pred[]>()
    for (const p of preds) {
      const l = byMatch.get(p.match_id) ?? []
      l.push(p)
      byMatch.set(p.match_id, l)
    }
    for (const m of todo) {
      const p = standingPrediction(byMatch.get(m.id) ?? [], m.utc_date)
      if (!p) continue // a no-call stays a no-call
      rows.push({
        match_id: m.id,
        model_run_id: p.model_run_id,
        competition_id: m.competition_id,
        utc_date: m.utc_date,
        p_home: p.p_home,
        p_draw: p.p_draw,
        p_away: p.p_away,
        p_over_25: p.p_over_25,
        p_btts_yes: p.p_btts_yes,
        home_goals: m.home_goals,
        away_goals: m.away_goals,
        ...scorePrediction(p, m.home_goals as number, m.away_goals as number),
      })
    }
  }
  await db.upsert('prediction_scores', 'match_id,model_run_id', rows)
  if (rows.length > 0) log.push(`scored ${rows.length} prediction(s)`)
}

async function settleSlips(db: Db, now: Date, log: string[]): Promise<void> {
  const cols = 'id,slip_date,target_odds,status,legs'
  const pending = await db.select<SlipRow>(`daily_slips?select=${cols}&status=eq.pending&limit=100`)
  // A slip dies on its first lost leg; its other legs still get their own result later.
  const stale = await db.select<SlipRow>(
    `daily_slips?select=${cols}&status=neq.pending&legs=cs.${encodeURIComponent('[{"result":"pending"}]')}&limit=100`
  )
  const slips = [...pending, ...stale]
  if (slips.length === 0) return
  const ids = [...new Set(slips.flatMap((s) => s.legs.map((l) => l.match_id)))]
  const rows = await db.select<Finished & { status: string }>(
    `matches?select=id,status,utc_date,home_goals,away_goals&id=in.(${ids.join(',')})&limit=1000`
  )
  const results: Results = new Map()
  const matches = new Map<number, MatchInfo>()
  for (const m of rows) {
    matches.set(m.id, m)
    if (m.status === 'FINISHED' && m.home_goals != null && m.away_goals != null) {
      results.set(m.id, [m.home_goals, m.away_goals])
    }
  }
  for (const s of slips) {
    // A leg whose match was not played is void and the slip settles on the rest.
    const patch = resettlePatch(s, results, voidIds(s.legs, matches, now))
    if (!patch) continue
    const body: Record<string, unknown> = { ...patch }
    if (patch.status) body.settled_at = now.toISOString()
    await db.patch(`daily_slips?id=eq.${s.id}`, body)
    log.push(
      patch.status
        ? `slip ${s.id} ${patch.status}: ${patch.legs_won}/${patch.legs.length} legs`
        : `slip ${s.id} legs backfilled: ${patch.legs_won}/${patch.legs.length}`
    )
  }
}

/** Score and settle. Each half is independent and best-effort: one failing never blocks the other. */
export async function runPostMatch(db: Db, now: Date, log: string[]): Promise<void> {
  try {
    await scoreFinished(db, now, log)
  } catch (e) {
    log.push(`scoring failed: ${String(e)}`)
  }
  try {
    await settleSlips(db, now, log)
  } catch (e) {
    log.push(`slip settlement failed: ${String(e)}`)
  }
}
