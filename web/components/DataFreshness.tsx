import { getLastUpdated } from '@/lib/queries'

// The daily pipeline refreshes predictions every ~24h. If the newest prediction is older than this,
// something is wrong (ingest/predict failed, credit ran out, source blocked) and we say so plainly
// rather than presenting stale numbers as current — the honesty contract applied to freshness.
const STALE_HOURS = 36

export default async function DataFreshness() {
  const iso = await getLastUpdated()
  if (!iso) return null
  const updated = new Date(iso)
  const ageHours = (Date.now() - updated.getTime()) / 3_600_000
  const stamp = updated.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  })
  const stale = ageHours > STALE_HOURS
  return (
    <div className={`mt-1 text-[12px] ${stale ? 'text-away-ink' : 'text-mut'}`}>
      Updated {stamp} UTC{stale ? ' · data may be delayed' : ''}
    </div>
  )
}
