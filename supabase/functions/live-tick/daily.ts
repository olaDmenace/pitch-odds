// Self-heal for the daily pipeline, on the reliable clock.
//
// GitHub's cron is best-effort: the daily run (then 06:17 UTC) was skipped outright on 4, 5 and 6
// December 2026, and the 2-hourly refresh job that used to notice a skipped daily run is on
// the same cron, so on 6 December nothing noticed until mid-afternoon (no predictions, no
// slips). pg_cron calls this function every 5 minutes without fail, so the check lives here:
// if the morning has passed and no model run was written today, dispatch pipeline.yml.
//
// The refresh job's own self-heal step stays as a second net (it needs no vault token).

// The cron is 04:47 UTC and slips are due before 09:00 in Nigeria (08:00 UTC), so a run that
// has not happened by 06:00 is dispatched from here and still lands in time.
export const HEAL_FROM_HOUR_UTC = 6
export const HEAL_GAP_MS = 60 * 60_000 // one dispatch an hour: a run writes model_runs in minutes
export const HEAL_MAX_PER_DAY = 4 // a pipeline that keeps failing is not fixed by a fifth run
export const HEAL_STATE_KEY = 'daily_heal'

export type HealState = { day: string; count: number; last: string }

export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10)
}

// Pure decision, so it is testable. `ranToday`: a model_runs row exists since 00:00 UTC.
export function shouldHealDaily(now: Date, ranToday: boolean, state: HealState | null): boolean {
  if (ranToday || now.getUTCHours() < HEAL_FROM_HOUR_UTC) return false
  if (!state || state.day !== utcDay(now)) return true
  if (state.count >= HEAL_MAX_PER_DAY) return false
  return now.getTime() - new Date(state.last).getTime() >= HEAL_GAP_MS
}

export function nextHealState(now: Date, state: HealState | null): HealState {
  const day = utcDay(now)
  const count = state && state.day === day ? state.count + 1 : 1
  return { day, count, last: now.toISOString() }
}
