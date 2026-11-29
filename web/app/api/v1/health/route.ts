import { assess } from '@/lib/health'
import { readHealthFacts } from '@/lib/healthFacts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Public health check: 200 when the data pipeline is fresh, 503 when it is not. Point any
// uptime monitor at this URL for a second, independent alarm beside the hourly watchdog
// (app/api/cron/watchdog). It reports the same facts the watchdog judges and nothing private.
export async function GET() {
  const now = new Date()
  const facts = await readHealthFacts(now)
  const problems = assess(facts, now)
  return Response.json(
    {
      ok: problems.length === 0,
      checked_at: now.toISOString(),
      database: facts.dbReachable ? 'up' : 'down',
      last_prediction_run: facts.lastModelRunAt,
      finished_last_3_days: facts.finishedRecently,
      scored_last_3_days: facts.scoredRecently,
      problems: problems.map((p) => p.code),
    },
    {
      status: problems.length === 0 ? 200 : 503,
      headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, s-maxage=300' },
    }
  )
}
