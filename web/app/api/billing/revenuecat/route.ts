import { NextResponse } from 'next/server'
import { supabaseService } from '@/lib/supabaseService'

// RevenueCat webhook -> subscriptions rows for Apple IAP (provider 'apple'). RevenueCat is
// the receipt-truth layer; we mirror its entitlement events into the same table Flutterwave
// writes, so is_pro() stays provider-blind. Auth: shared secret in the Authorization header
// (set the same value in the RevenueCat dashboard and in REVENUECAT_WEBHOOK_SECRET).
export const dynamic = 'force-dynamic'

const ACTIVE_EVENTS = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'UNCANCELLATION',
  'PRODUCT_CHANGE',
  'SUBSCRIPTION_EXTENDED',
])
const ENDED_EVENTS = new Set(['EXPIRATION'])
// CANCELLATION = auto-renew turned off; access continues until expiration, so not an end.

type RcEvent = {
  type?: string
  app_user_id?: string
  expiration_at_ms?: number
  purchased_at_ms?: number
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: Request) {
  const secret = process.env.REVENUECAT_WEBHOOK_SECRET?.trim()
  if (!secret || req.headers.get('authorization') !== secret) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }
  let event: RcEvent
  try {
    event = ((await req.json()) as { event?: RcEvent }).event ?? {}
  } catch {
    return NextResponse.json({ error: 'bad payload' }, { status: 400 })
  }

  const type = event.type ?? ''
  const userId = event.app_user_id ?? ''
  // Purchases made before sign-in carry a $RCAnonymousID — nothing to grant yet; RevenueCat
  // re-fires attribution once logIn() aliases the user, so dropping these is safe.
  if (!UUID_RE.test(userId)) return NextResponse.json({ ok: true, note: 'anonymous user' })
  if (!ACTIVE_EVENTS.has(type) && !ENDED_EVENTS.has(type)) {
    return NextResponse.json({ ok: true, note: `ignored ${type}` })
  }

  const svc = supabaseService()
  const periodEnd = event.expiration_at_ms ? new Date(event.expiration_at_ms).toISOString() : null
  const { error } = await svc.from('subscriptions').upsert(
    {
      profile_id: userId,
      plan_id: 'pro',
      status: ACTIVE_EVENTS.has(type) ? 'active' : 'cancelled',
      current_period_end: periodEnd,
      provider: 'apple',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'profile_id,plan_id' }
  )
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
