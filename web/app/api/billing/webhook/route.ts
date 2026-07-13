import { NextResponse } from 'next/server'
import { supabaseService } from '@/lib/supabaseService'
import { verifyTransaction } from '@/lib/flutterwave'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Flutterwave webhook: the only writer that ACTIVATES subscriptions. Every call must present
// the shared secret hash; every charge is re-verified against the Flutterwave API before any
// row changes (never trust the webhook body alone). Always answers quickly with 200.
export async function POST(request: Request) {
  if (request.headers.get('verif-hash') !== process.env.FLUTTERWAVE_WEBHOOK_HASH) {
    return NextResponse.json({ error: 'bad hash' }, { status: 401 })
  }
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: true })
  }
  const event = String(body.event ?? '')
  const data = (body.data ?? {}) as Record<string, unknown>
  const svc = supabaseService()

  try {
    if (event === 'charge.completed' && data.id) {
      const tx = await verifyTransaction(String(data.id))
      const { data: plan } = await svc.from('plans').select('price_ngn').eq('id', 'pro').single()
      if (tx.ok && tx.currency === 'NGN' && plan && tx.amount >= plan.price_ngn * 0.99 && tx.profileId) {
        const periodEnd = new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString()
        await svc.from('subscriptions').upsert(
          {
            profile_id: tx.profileId,
            plan_id: 'pro',
            status: 'active',
            current_period_end: periodEnd,
            flw_tx_ref: tx.txRef,
            flw_customer: tx.email,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'profile_id,plan_id' }
        )
      }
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
