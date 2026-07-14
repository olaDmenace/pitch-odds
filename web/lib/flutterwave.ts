// Minimal server-side Flutterwave v3 client: payment plans, hosted checkout, verification.
// Docs: https://developer.flutterwave.com — Standard checkout + Payment Plans.

const BASE = 'https://api.flutterwave.com/v3'

function headers() {
  const key = process.env.FLUTTERWAVE_SECRET_KEY?.trim()
  if (!key) throw new Error('Missing FLUTTERWAVE_SECRET_KEY')
  return { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
}

async function flw(path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(`${BASE}${path}`, { ...init, headers: headers() })
  const body = (await res.json()) as { status?: string; message?: string; data?: unknown }
  if (!res.ok || body.status !== 'success') {
    throw new Error(`Flutterwave ${path}: ${res.status} ${body.message ?? ''}`)
  }
  return body.data as Record<string, unknown>
}

export async function createPaymentPlan(name: string, amountNgn: number): Promise<string> {
  const data = await flw('/payment-plans', {
    method: 'POST',
    body: JSON.stringify({ name, amount: amountNgn, currency: 'NGN', interval: 'monthly' }),
  })
  return String(data.id)
}

export async function createCheckoutLink(opts: {
  txRef: string
  amountNgn: number
  planFlwId?: string // recurring plans only; passes are one-time charges
  email: string
  profileId: string
  redirectUrl: string
  title?: string
}): Promise<string> {
  const data = await flw('/payments', {
    method: 'POST',
    body: JSON.stringify({
      tx_ref: opts.txRef,
      amount: opts.amountNgn,
      currency: 'NGN',
      // OPay rides the NGN hosted checkout as a payment option (enable it in the FLW
      // dashboard's payment methods); unknown options are ignored gracefully.
      payment_options: 'card, banktransfer, ussd, opay, account',
      ...(opts.planFlwId ? { payment_plan: opts.planFlwId } : {}),
      redirect_url: opts.redirectUrl,
      customer: { email: opts.email },
      meta: { profile_id: opts.profileId },
      customizations: { title: opts.title ?? 'PitchOdds Pro' },
    }),
  })
  return String(data.link)
}

export async function verifyTransaction(txId: string | number): Promise<{
  ok: boolean
  amount: number
  currency: string
  profileId: string | null
  txRef: string
  email: string | null
}> {
  const d = await flw(`/transactions/${txId}/verify`)
  const meta = (d.meta ?? {}) as Record<string, unknown>
  return {
    ok: d.status === 'successful',
    amount: Number(d.amount ?? 0),
    currency: String(d.currency ?? ''),
    profileId: meta.profile_id ? String(meta.profile_id) : null,
    txRef: String(d.tx_ref ?? ''),
    email: (d.customer as Record<string, unknown> | undefined)?.email as string | null,
  }
}
