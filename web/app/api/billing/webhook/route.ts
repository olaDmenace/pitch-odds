import { NextResponse } from 'next/server'
import { supabaseService } from '@/lib/supabaseService'
import { activateFromTransaction } from '@/lib/billing'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Flutterwave allows ONE webhook URL per account, and this account serves two projects — so
// this route is the account's global receiver AND router: events that are ours (tx_ref 'po-*'
// or our payment plan) are processed here; everything else is forwarded, fire-and-forget, to
// the other project's original webhook URL (FLW_FORWARD_WEBHOOK_URL). Same hash, same body.
// Ours are activated only after re-verifying the charge against the Flutterwave API.
export async function POST(request: Request) {
  if (request.headers.get('verif-hash') !== process.env.FLUTTERWAVE_WEBHOOK_HASH) {
    return NextResponse.json({ error: 'bad hash' }, { status: 401 })
  }
  const raw = await request.text()
  let body: Record<string, unknown>
  try {
    body = JSON.parse(raw)
  } catch {
    return NextResponse.json({ ok: true })
  }
  const event = String(body.event ?? '')
  const data = (body.data ?? {}) as Record<string, unknown>
  const txRef = String(data.tx_ref ?? '')
  const svc = supabaseService()

  const { data: plan } = await svc.from('plans').select('flw_plan_id').eq('id', 'pro').single()
  const ours =
    txRef.startsWith('po-') ||
    (data.payment_plan != null && String(data.payment_plan) === String(plan?.flw_plan_id ?? ''))

  if (!ours) {
    const forward = process.env.FLW_FORWARD_WEBHOOK_URL
    if (forward) {
      // Fire-and-forget: the sibling project answers for itself; we still 200 immediately.
      fetch(forward, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'verif-hash': process.env.FLUTTERWAVE_WEBHOOK_HASH ?? '',
        },
        body: raw,
      }).catch(() => {})
    }
    return NextResponse.json({ ok: true, forwarded: !!forward })
  }

  try {
    if (event === 'charge.completed' && data.id) {
      await activateFromTransaction(String(data.id))
    } else if (event === 'subscription.cancelled') {
      const email = (data.customer as Record<string, unknown> | undefined)?.email
      if (email) {
        const { data: prof } = await svc.from('profiles').select('id').eq('email', email).single()
        if (prof) {
          await svc
            .from('subscriptions')
            .update({ status: 'cancelled', updated_at: new Date().toISOString() })
            .eq('profile_id', prof.id)
            .eq('plan_id', 'pro')
        }
      }
    }
  } catch {
    /* verified-write failures surface in Vercel logs; webhook must still 200 to avoid storms */
  }
  return NextResponse.json({ ok: true })
}
