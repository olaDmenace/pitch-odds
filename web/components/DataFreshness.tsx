import { getLastUpdated } from '@/lib/queries'

// The daily pipeline refreshes predictions every ~24h. If the newest prediction is older than this,
// something is wrong (ingest/predict failed, credit ran out, source blocked) and we say so plainly
// rather than presenting stale numbers as current - the honesty contract applied to freshness.
const STALE_HOURS = 36
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n: number) => String(n).padStart(2, '0')

export default async function DataFreshness() {
  const iso = await getLastUpdated()
  if (!iso) return null
  const updated = new Date(iso)
  // Format from UTC getters (deterministic from the data) rather than locale-dependent helpers.
  const stamp =
    `${updated.getUTCDate()} ${MONTHS[updated.getUTCMonth()]}, ` +
    `${pad(updated.getUTCHours())}:${pad(updated.getUTCMinutes())}`
  // A freshness check must read the clock; in an ISR-cached server component the render-time "now"
  // is at most one revalidation window old, which is immaterial against a 36-hour staleness bar.
  // eslint-disable-next-line react-hooks/purity
  const stale = (Date.now() - updated.getTime()) / 3_600_000 > STALE_HOURS
  return (
    <div className={`mt-1 text-[12px] ${stale ? 'text-signal-ink' : 'text-mut'}`}>
      Updated {stamp} UTC{stale ? ' · data may be delayed' : ''}
    </div>
  )
}
