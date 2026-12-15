// The Monday email digest, on the reliable clock.
//
// GitHub's cron is best-effort: the 08:00 UTC Monday run of weekly.yml started at 21:19 on
// 7 December 2026 and at 04:24 on TUESDAY 15 December. pg_cron calls this function every
// 5 minutes without fail, so the trigger lives here: on Monday from 08:00 UTC, if this week's
// digest has not been claimed, dispatch weekly.yml.
//
// GitHub's own cron stays as the fallback, so both can fire in the same week. What stops a
// second email is send_digest.py: it claims the week in ops_state (DIGEST_STATE_KEY) before the
// first email and does nothing when the week is already claimed. The key and the week format
// (the date of that week's Monday, UTC) are shared with model/src/pitchodds/digest.py: change
// one, change the other.
import { utcDay } from './daily.ts'

export const DIGEST_HOUR_UTC = 8
export const DIGEST_GAP_MS = 60 * 60_000 // one dispatch an hour: the job takes about a minute
export const DIGEST_MAX_PER_WEEK = 4
export const DIGEST_STATE_KEY = 'weekly_digest' // written by send_digest.py
export const DIGEST_DISPATCH_KEY = 'weekly_digest_dispatch' // written here

export type DigestState = { week: string }
export type DispatchState = { week: string; count: number; last: string }

// The Monday (UTC) of the week `now` falls in, as YYYY-MM-DD.
export function digestWeek(now: Date): string {
  const sinceMonday = (now.getUTCDay() + 6) % 7
  return utcDay(new Date(now.getTime() - sinceMonday * 86_400_000))
}

export function inDigestWindow(now: Date): boolean {
  return now.getUTCDay() === 1 && now.getUTCHours() >= DIGEST_HOUR_UTC
}

export function shouldDispatchDigest(
  now: Date,
  sent: DigestState | null,
  state: DispatchState | null
): boolean {
  if (!inDigestWindow(now)) return false
  const week = digestWeek(now)
  if (sent?.week === week) return false
  if (!state || state.week !== week) return true
  if (state.count >= DIGEST_MAX_PER_WEEK) return false
  return now.getTime() - new Date(state.last).getTime() >= DIGEST_GAP_MS
}

export function nextDispatchState(now: Date, state: DispatchState | null): DispatchState {
  const week = digestWeek(now)
  const count = state && state.week === week ? state.count + 1 : 1
  return { week, count, last: now.toISOString() }
}
