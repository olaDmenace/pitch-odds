import { NextResponse } from 'next/server'
import { supabaseAuth } from '@/lib/supabaseAuth'
import { supabaseService } from '@/lib/supabaseService'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Redeem a promo code for free Pro days (v1: free_days codes; percent_off is reserved for a
// later checkout integration). One redemption per code per account, enforced by unique index.
export async function POST(request: Request) {
  const supabase = await supabaseAuth()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'sign in first' }, { status: 401 })

  const { code } = (await request.json().catch(() => ({}))) as { code?: string }
  const clean = (code ?? '').trim().toUpperCase()
  if (!clean) return NextResponse.json({ error: 'enter a code' }, { status: 400 })

  const svc = supabaseService()
  const { data: promo } = await svc.from('promo_codes').select('*').eq('code', clean).single()
  const expired = promo?.expires_at && new Date(promo.expires_at).getTime() < Date.now()
  const exhausted = promo?.max_redemptions != null && promo.redeemed >= promo.max_redemptions
  if (!promo?.active || expired || exhausted || promo.free_days <= 0) {
    return NextResponse.json({ error: 'invalid or expired code' }, { status: 400 })
  }

  const { error: redeemErr } = await svc
    .from('promo_redemptions')
    .insert({ code: clean, profile_id: user.id })
  if (redeemErr) return NextResponse.json({ error: 'code already used on this account' }, { status: 400 })
  await svc.from('promo_codes').update({ redeemed: promo.redeemed + 1 }).eq('code', clean)

  // Extend from the later of now / existing period end, so stacking a code never shortens.
  const { data: sub } = await svc
    .from('subscriptions')
    .select('current_period_end, status')
    .eq('profile_id', user.id)
    .eq('plan_id', 'pro')
    .maybeSingle()
  const base = Math.max(
    Date.now(),
    sub?.current_period_end ? new Date(sub.current_period_end).getTime() : 0
  )
  const periodEnd = new Date(base + promo.free_days * 24 * 3600 * 1000).toISOString()
  await svc.from('subscriptions').upsert(
    {
      profile_id: user.id,
      plan_id: 'pro',
      status: sub?.status === 'active' ? 'active' : 'trialing',
      current_period_end: periodEnd,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'profile_id,plan_id' }
  )
  return NextResponse.json({ ok: true, proUntil: periodEnd })
}
