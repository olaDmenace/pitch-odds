'use client'

import { useState } from 'react'

// Subscribe + promo redemption. Mutations go through the billing routes; this component only
// reflects their answers — it never computes entitlement itself.
export default function BillingActions({ active }: { active: boolean }) {
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  const subscribe = async () => {
    setBusy(true)
    setMsg(null)
    const res = await fetch('/api/billing/checkout', { method: 'POST' })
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
        <button
          onClick={subscribe}
          disabled={busy}
          className="w-full rounded-xl border border-home bg-home px-4 py-2.5 text-[15px] font-semibold text-on-home transition disabled:opacity-60"
        >
          {busy ? 'One moment…' : 'Go Pro'}
        </button>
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
