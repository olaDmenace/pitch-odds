// Outage watchdog: pure assessment of "is the data pipeline alive?".
//
// Why this exists: from 2026-09-21 to 2026-11-28 the database was paused and every scheduled
// job failed, and nobody was told. The site kept rendering ten-week-old numbers. The checks
// here are deliberately few and blunt, so a real outage cannot hide behind a clever rule.

export type HealthFacts = {
  /** False when the database could not be read at all (paused project, network, bad key). */
  dbReachable: boolean
  dbError?: string
  /** Newest model_runs.run_at: the daily pipeline writes one per competition per run. */
  lastModelRunAt: string | null
  /** Matches that finished between 72 h and 8 h ago. */
  finishedRecently: number
  /** prediction_scores rows for that same window. */
  scoredRecently: number
  /** Upcoming fixtures in the next 48 h. */
  upcoming48h: number
}

export type Problem = { code: 'db_down' | 'predictions_stale' | 'scoring_stalled'; detail: string }

/** The daily run is at 05:17 UTC; 30 h allows a late or self-healed run before alerting. */
export const MAX_MODEL_RUN_AGE_H = 30
/** Below this many finished matches, an empty scoring window proves nothing. */
export const MIN_FINISHED_FOR_SCORING_CHECK = 5

const hoursBetween = (a: Date, b: Date) => (a.getTime() - b.getTime()) / 3_600_000

export function assess(facts: HealthFacts, now: Date): Problem[] {
  if (!facts.dbReachable) {
    return [
      {
        code: 'db_down',
        detail: `The database cannot be read (${facts.dbError ?? 'no response'}). If the Supabase project is paused, restore it from the Supabase dashboard.`,
      },
    ]
  }
  const problems: Problem[] = []
  const age = facts.lastModelRunAt ? hoursBetween(now, new Date(facts.lastModelRunAt)) : Infinity
  if (age > MAX_MODEL_RUN_AGE_H) {
    const how = Number.isFinite(age) ? `${Math.round(age)} hours ago` : 'never'
    problems.push({
      code: 'predictions_stale',
      detail: `The daily pipeline last wrote predictions ${how} (limit ${MAX_MODEL_RUN_AGE_H} h). ${facts.upcoming48h} fixture(s) kick off in the next 48 hours on stale numbers.`,
    })
  }
  if (facts.finishedRecently >= MIN_FINISHED_FOR_SCORING_CHECK && facts.scoredRecently === 0) {
    problems.push({
      code: 'scoring_stalled',
      detail: `${facts.finishedRecently} matches finished in the last three days and none has been scored. The refresh job (ingest, scoring, slip settlement) is not running.`,
    })
  }
  return problems
}

export type AlertState = { signature: string; alertedAt: string } | null

/** Re-send an unchanged alert this often while the problem lasts. */
export const REALERT_HOURS = 12
/** With the database down there is nowhere to keep state, so alert on these UTC hours only. */
export const DB_DOWN_ALERT_HOURS = [0, 6, 12, 18]

export const signatureOf = (problems: Problem[]) => problems.map((p) => p.code).sort().join('+')

export type Decision = 'none' | 'alert' | 'recovered'

/** What to send, given the problems now and what was last alerted. */
export function decide(problems: Problem[], state: AlertState, now: Date): Decision {
  const sig = signatureOf(problems)
  if (problems.some((p) => p.code === 'db_down')) {
    return DB_DOWN_ALERT_HOURS.includes(now.getUTCHours()) ? 'alert' : 'none'
  }
  if (problems.length === 0) return state ? 'recovered' : 'none'
  if (!state || state.signature !== sig) return 'alert'
  return hoursBetween(now, new Date(state.alertedAt)) >= REALERT_HOURS ? 'alert' : 'none'
}
