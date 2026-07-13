'use client'

import { useState } from 'react'

// Admin forms: Pro price + promo minting. Server routes re-verify is_admin; these forms are UX.
export default function AdminControls({ currentPrice }: { currentPrice: number }) {
  const [price, setPrice] = useState(String(currentPrice))
  const [code, setCode] = useState('')
  const [days, setDays] = useState('30')
  const [cap, setCap] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  const post = async (url: string, body: unknown) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const out = await res.json().catch(() => ({}))
    setMsg(res.ok ? '✓ saved' : (out.error ?? 'failed'))
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pt-6">
      <h2 className="font-display text-lg font-bold">Billing controls</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <form
          onSubmit={(e) => { e.preventDefault(); post('/api/admin/plan', { price_ngn: Number(price) }) }}
          className="rounded-xl border border-bd bg-surface px-4 py-3"
        >
          <div className="text-[11px] uppercase tracking-wider text-mut">Pro price (NGN/month)</div>
          <div className="mt-2 flex gap-2">
            <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric"
              className="w-full rounded-lg border border-bd bg-bg px-3 py-1.5 text-[14px] outline-none focus:border-home/60" />
            <button className="rounded-lg border border-home bg-home px-3 py-1.5 text-[13px] font-semibold text-on-home">Save</button>
          </div>
          <p className="mt-1.5 text-[11px] text-mut">Next checkout uses the new price; current subscribers keep their plan.</p>
        </form>
        <form
          onSubmit={(e) => { e.preventDefault(); post('/api/admin/promo', { code, free_days: Number(days), max_redemptions: cap ? Number(cap) : null }) }}
          className="rounded-xl border border-bd bg-surface px-4 py-3"
        >
          <div className="text-[11px] uppercase tracking-wider text-mut">Mint promo code</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="LAUNCH30"
              className="w-32 flex-1 rounded-lg border border-bd bg-bg px-3 py-1.5 text-[14px] outline-none focus:border-home/60" />
            <input value={days} onChange={(e) => setDays(e.target.value)} inputMode="numeric" title="free days"
              className="w-16 rounded-lg border border-bd bg-bg px-3 py-1.5 text-[14px] outline-none focus:border-home/60" />
            <input value={cap} onChange={(e) => setCap(e.target.value)} inputMode="numeric" placeholder="cap"
              className="w-16 rounded-lg border border-bd bg-bg px-3 py-1.5 text-[14px] outline-none focus:border-home/60" />
            <button className="rounded-lg border border-home bg-home px-3 py-1.5 text-[13px] font-semibold text-on-home">Mint</button>
          </div>
          <p className="mt-1.5 text-[11px] text-mut">code · free days · optional redemption cap.</p>
        </form>
      </div>
      {msg && <p className="mt-2 text-[13px] text-mut">{msg}</p>}
    </div>
  )
}
