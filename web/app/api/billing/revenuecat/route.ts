import { NextResponse } from 'next/server'
import { supabaseService } from '@/lib/supabaseService'

// RevenueCat webhook -> subscriptions rows for Apple IAP (provider 'apple') and Google Play
// Billing (provider 'google'). RevenueCat is the receipt-truth layer; we mirror its entitlement events into the same table Flutterwave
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
  store?: string
  app_user_id?: string
  product_id?: string
  expiration_at_ms?: number
  purchased_at_ms?: number
}

// Which store took the money. Anything that is not Google Play is recorded as Apple, the
// only other store this app sells through.
function providerOf(event: RcEvent): 'apple' | 'google' {
  return event.store === 'PLAY_STORE' ? 'google' : 'apple'
}

// Non-renewing passes: the stores don't track their expiry — we do, mirroring the web's
// Flutterwave passes. Durations must stay in lockstep with the plans table copy.
const PASS_DAYS: Record<string, number> = {
  weekend_pass_1: 3,
  season_pass_1: 304, // "the whole season" — 10 months, same as the web Season Pass
  // The original ids were burned in ASC (created as subscriptions, deleted) — kept here in
  // case any RevenueCat replay references them.
  pro_weekend: 3,
  pro_season: 304,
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

  // Weekend / Season passes arrive as NON_RENEWING_PURCHASE with no expiration — compute it,
  // and only ever EXTEND (a weekend pass must never shorten a running season pass).
  if (type === 'NON_RENEWING_PURCHASE') {
    const days = PASS_DAYS[event.product_id ?? '']
    if (!days) return NextResponse.json({ ok: true, note: `unknown product ${event.product_id}` })
    const svc = supabaseService()
    const purchasedAt = event.purchased_at_ms ?? Date.now()
    const newEnd = new Date(purchasedAt + days * 86_400_000)
    const { data: existing } = await svc
      .from('subscriptions')
      .select('current_period_end')
      .eq('profile_id', userId)
      .eq('plan_id', 'pro')
      .maybeSingle()
    const currentEnd = existing?.current_period_end ? new Date(existing.current_period_end) : null
    const periodEnd = currentEnd && currentEnd > newEnd ? currentEnd : newEnd
    const { error } = await svc.from('subscriptions').upsert(
      {
        profile_id: userId,
        plan_id: 'pro',
        status: 'active',
        current_period_end: periodEnd.toISOString(),
        provider: providerOf(event),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'profile_id,plan_id' }
    )
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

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
      provider: providerOf(event),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'profile_id,plan_id' }
  )
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
