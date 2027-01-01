import { createClient } from '@supabase/supabase-js'
import { cleanMeta, cleanScreen, isAppEvent } from '@/lib/appEvents'

// Usage beacon for the native app (mobile/lib/track.ts). Validates, then writes one row with
// the service key into the policy-less app_usage table (migration 0044). Always answers 204:
// tracking must never surface an error in the app, and a caller learns nothing about whether
// a row was written. No account id, no IP and no device identifier is stored.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_CONTENT = new Response(null, { status: 204 })

// Same best-effort per-IP speed bump as /api/track. Each serverless instance keeps its own
// window; the table's CHECK constraints are the real bound.
const RATE_LIMIT = 120
const RATE_WINDOW_MS = 60_000
const hits = new Map<string, { n: number; resetAt: number }>()

function rateLimited(ip: string, now: number): boolean {
  if (hits.size > 10_000) hits.clear()
  const h = hits.get(ip)
  if (!h || now >= h.resetAt) {
    hits.set(ip, { n: 1, resetAt: now + RATE_WINDOW_MS })
    return false
  }
  h.n += 1
  return h.n > RATE_LIMIT
}

export async function POST(req: Request) {
  let payload: unknown
  try {
    payload = await req.json()
  } catch {
    return NO_CONTENT
  }
  const d = payload as Record<string, unknown>
  if (typeof d.event !== 'string' || !isAppEvent(d.event)) return NO_CONTENT
  if (d.platform !== 'ios' && d.platform !== 'android') return NO_CONTENT

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  if (rateLimited(ip, Date.now())) return NO_CONTENT

  const session =
    typeof d.session === 'string' && /^[a-z0-9-]{8,64}$/i.test(d.session) ? d.session : null
  const version =
    typeof d.version === 'string' && /^[0-9a-z.+-]{1,20}$/i.test(d.version) ? d.version : null
  const country = req.headers.get('x-vercel-ip-country')
  const row = {
    session,
    platform: d.platform,
    version,
    country: country && /^[A-Z]{2}$/.test(country) ? country : null,
    event: d.event,
    screen: cleanScreen(d.screen),
    pro: typeof d.pro === 'boolean' ? d.pro : null,
    meta: cleanMeta(d.meta),
  }

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const svcKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    if (url && svcKey) {
      const svc = createClient(url, svcKey, { auth: { persistSession: false } })
      await svc.from('app_usage').insert(row)
    }
  } catch {
    /* usage rows are best-effort */
  }
  return NO_CONTENT
}
