import { createClient } from '@supabase/supabase-js'
import type { HealthFacts } from './health'

// Reads the handful of facts the watchdog judges. Uses the anon key (public tables only), so
// the public health endpoint and the private watchdog share one reader and neither needs the
// service role for this. Every query is a count or a single row: bytes, not kilobytes.
export async function readHealthFacts(now: Date): Promise<HealthFacts> {
  const down = (dbError: string): HealthFacts => ({
    dbReachable: false,
    dbError,
    lastModelRunAt: null,
    finishedRecently: 0,
    scoredRecently: 0,
    upcoming48h: 0,
  })
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return down('Supabase URL or anon key missing from the environment')

  const iso = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString()
  try {
    const db = createClient(url, key, {
      auth: { persistSession: false },
      // A paused project hangs or 5xx's; never let the watchdog itself time out.
      global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10_000) }) },
    })
    const [run, finished, scored, upcoming] = await Promise.all([
      db.from('model_runs').select('run_at').order('run_at', { ascending: false }).limit(1),
      db
        .from('matches')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'FINISHED')
        .gte('utc_date', iso(-72))
        .lte('utc_date', iso(-8)),
      db
        .from('prediction_scores')
        .select('match_id', { count: 'exact', head: true })
        .gte('utc_date', iso(-72))
        .lte('utc_date', iso(-8)),
      db
        .from('matches')
        .select('id', { count: 'exact', head: true })
        .in('status', ['SCHEDULED', 'TIMED'])
        .gte('utc_date', iso(0))
        .lte('utc_date', iso(48)),
    ])
    const err = run.error ?? finished.error ?? scored.error ?? upcoming.error
    if (err) return down(err.message.slice(0, 160))
    return {
      dbReachable: true,
      lastModelRunAt: (run.data?.[0]?.run_at as string | undefined) ?? null,
      finishedRecently: finished.count ?? 0,
      scoredRecently: scored.count ?? 0,
      upcoming48h: upcoming.count ?? 0,
    }
  } catch (e) {
    return down(String(e).slice(0, 160))
  }
}
