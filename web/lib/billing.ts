import { supabaseService } from './supabaseService'
import { verifyTransaction } from './flutterwave'
import { sendEmail, templates } from './emails'

// Shared activation: verify a Flutterwave transaction server-side and, if it's a genuine
// successful NGN charge for our plan at (>=) the DB price, activate/extend the subscription.
// Used by BOTH the webhook (renewals, async) and the checkout redirect (instant first
// activation) — the same trust bar either way: we only ever believe the Flutterwave API.
export async function activateFromTransaction(txId: string | number): Promise<boolean> {
  const tx = await verifyTransaction(txId)
  if (!tx.ok || tx.currency !== 'NGN' || !tx.profileId || !tx.txRef.startsWith('po-')) return false
  const svc = supabaseService()
  const { data: plan } = await svc.from('plans').select('price_ngn').eq('id', 'pro').single()
  if (!plan || tx.amount < plan.price_ngn * 0.99) return false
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
  if (tx.email) await sendEmail(tx.email, templates.pro_activated(periodEnd.slice(0, 10)))

  // Referral conversion: idempotent in SQL (one reward per referee, ever) — safe on renewals.
  const { data: rewarded } = await svc
    .rpc('grant_referral_reward', { referee: tx.profileId })
    .then((r) => r, () => ({ data: false }))
  if (rewarded === true) {
    const { data: referee } = await svc
      .from('profiles').select('referred_by').eq('id', tx.profileId).single()
    if (referee?.referred_by) {
      const [{ data: refProf }, { data: refSub }] = await Promise.all([
        svc.from('profiles').select('email').eq('id', referee.referred_by).single(),
        svc.from('subscriptions').select('current_period_end')
          .eq('profile_id', referee.referred_by).eq('plan_id', 'pro').maybeSingle(),
      ])
      if (refProf?.email) {
        await sendEmail(refProf.email,
          templates.referral_reward(30, String(refSub?.current_period_end ?? '').slice(0, 10)))
      }
    }
  }
  return true
}
