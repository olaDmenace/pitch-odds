import { NextResponse } from 'next/server'
import { supabaseAuth } from '@/lib/supabaseAuth'
import { supabaseService } from '@/lib/supabaseService'
import { createCheckoutLink, createPaymentPlan } from '@/lib/flutterwave'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Starts a Pro subscription: ensures the Flutterwave payment plan mirrors the DB price, then
// returns a hosted checkout link. Auth required; all writes via the service client.
export async function POST(request: Request) {
  const supabase = await supabaseAuth()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user?.email) return NextResponse.json({ error: 'sign in first' }, { status: 401 })

  const body = (await request.json().catch(() => ({}))) as { plan?: string }
  const planId = ['pro', 'season', 'weekend'].includes(body.plan ?? '') ? body.plan! : 'pro'

  const svc = supabaseService()
  const { data: plan } = await svc.from('plans').select('*').eq('id', planId).single()
  if (!plan?.active) return NextResponse.json({ error: 'plan unavailable' }, { status: 400 })

  // Only the rolling monthly recurs; passes are one-time charges (no Flutterwave plan).
  let flwPlanId: string | undefined
  if (planId === 'pro') {
    flwPlanId = plan.flw_plan_id ?? undefined
    if (!flwPlanId) {
      flwPlanId = await createPaymentPlan(plan.name, plan.price_ngn)
      await svc.from('plans').update({ flw_plan_id: flwPlanId }).eq('id', 'pro')
    }
  }

  const origin = new URL(request.url).origin
  const link = await createCheckoutLink({
    // tx_ref carries the product so activation knows the entitlement duration.
    txRef: `po-${planId}-${user.id.slice(0, 8)}-${Date.now()}`,
    amountNgn: plan.price_ngn,
    planFlwId: flwPlanId,
    email: user.email,
    profileId: user.id,
    redirectUrl: `${origin}/account?from=checkout`,
    title: plan.name,
  })
  return NextResponse.json({ link })
}
