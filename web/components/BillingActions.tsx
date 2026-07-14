'use client'

import { useState } from 'react'

// Subscribe + promo redemption. Mutations go through the billing routes; this component only
// reflects their answers — it never computes entitlement itself.
export default function BillingActions({ active }: { active: boolean }) {
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  const subscribe = async (plan: 'pro' | 'season' | 'weekend' = 'pro') => {
    setBusy(true)
    setMsg(null)
    const res = await fetch('/api/billing/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan }),
    })
    const body = await res.json().catch(() => ({}))
    if (res.ok && body.link) location.href = body.link
    else {
      setMsg(body.error ?? 'Could not start checkout — try again.')
      setBusy(false)
    }
  }

  const redeem = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    const res = await fetch('/api/billing/promo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
    const body = await res.json().catch(() => ({}))
    setMsg(res.ok ? `Code applied — Pro until ${String(body.proUntil).slice(0, 10)} 🎉` : (body.error ?? 'Invalid code'))
    setBusy(false)
    if (res.ok) setTimeout(() => location.reload(), 1200)
  }

  return (
    <div className="mt-4">
      {!active && (
        <div className="flex flex-col gap-2">
          <button
            onClick={() => subscribe('pro')}
            disabled={busy}
            className="w-full rounded-xl border border-home bg-home px-4 py-2.5 text-[15px] font-semibold text-black transition disabled:opacity-60"
          >
            {busy ? 'One moment…' : 'Go Pro — monthly'}
          </button>
          <div className="flex gap-2">
            <button
              onClick={() => subscribe('season')}
              disabled={busy}
              className="flex-1 rounded-xl border border-bd bg-surface px-3 py-2 text-[13px] font-semibold text-ink transition hover:border-home/60 disabled:opacity-60"
            >
              Season Pass · ₦150,000
            </button>
            <button
              onClick={() => subscribe('weekend')}
              disabled={busy}
              className="flex-1 rounded-xl border border-bd bg-surface px-3 py-2 text-[13px] font-semibold text-ink transition hover:border-home/60 disabled:opacity-60"
            >
              Weekend · ₦5,000
            </button>
          </div>
          <p className="text-[11px] text-mut">
            Season Pass: 10 months, one payment (25% off). Weekend: 3 days of everything in Pro.
          </p>
        </div>
      )}
      <form onSubmit={redeem} className="mt-3 flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Promo code"
          className="flex-1 rounded-xl border border-bd bg-bg px-3 py-2 text-[14px] outline-none focus:border-home/60"
        />
        <button
          disabled={busy || !code.trim()}
          className="rounded-xl border border-bd bg-surface px-4 py-2 text-[14px] font-semibold text-mut transition hover:text-ink disabled:opacity-50"
        >
          Redeem
        </button>
      </form>
      {msg && <p className="mt-2 text-[13px] text-mut">{msg}</p>}
    </div>
  )
}
