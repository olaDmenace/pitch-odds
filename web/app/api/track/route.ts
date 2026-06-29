import { createClient } from '@supabase/supabase-js'
import { isTrackable } from '@/lib/trackEvents'

// First-party usage beacon. Validates and bot-filters, then inserts one row via the anon key
// under the INSERT-only RLS policy. Always returns 204 — tracking must never surface an error to
// the client, and we don't want to leak whether a write happened.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_CONTENT = new Response(null, { status: 204 })

// Cheap UA-based bot screen. Keeps the counts honest without a heavyweight bot library.
const BOT_RE = /bot|crawl|spider|slurp|preview|monitor|headless|phantom|curl|wget|python-|axios|node-fetch|go-http|lighthouse/i

export async function POST(req: Request) {
  let payload: unknown
  try {
    payload = await req.json()
  } catch {
    return NO_CONTENT
  }

  const data = payload as { event?: unknown; path?: unknown; session?: unknown; meta?: unknown }
  if (typeof data.event !== 'string' || !isTrackable(data.event)) return NO_CONTENT

  const ua = req.headers.get('user-agent') ?? ''
  if (!ua || BOT_RE.test(ua)) return NO_CONTENT

  const path = typeof data.path === 'string' ? data.path.slice(0, 200) : null
  const session = typeof data.session === 'string' ? data.session.slice(0, 64) : null
  const meta =
    data.meta && typeof data.meta === 'object' && !Array.isArray(data.meta) ? data.meta : null

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (url && key) {
      const sb = createClient(url, key, { auth: { persistSession: false } })
      await sb.from('app_events').insert({ event: data.event, path, session, meta })
    }
  } catch {
    /* analytics must never fail the request */
  }
  return NO_CONTENT
}
