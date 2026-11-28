'use client'

import { useState } from 'react'
import Button from './ui/Button'

// Disabled: sunken fill, faint text.
const OFF = 'disabled:border-transparent disabled:bg-sunken disabled:text-faint'

// Subscribe + promo redemption. Mutations go through the billing routes; this component only
// reflects their answers - it never computes entitlement itself.
export default function BillingActions({ active }: { active: boolean }) {
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  // Presentation only: whether the last message was a failure (drawn with the signal rule).
  const [failed, setFailed] = useState(false)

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
      setFailed(true)
      setMsg(body.error ?? 'Could not start checkout - try again.')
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
    setFailed(!res.ok)
    setMsg(res.ok ? `Code applied - Pro until ${String(body.proUntil).slice(0, 10)}` : (body.error ?? 'Invalid code'))
    setBusy(false)
    if (res.ok) setTimeout(() => location.reload(), 1200)
  }

  return (
    <div className="mt-5 border-t border-bd pt-4">
      {!active && (
        <div className="flex flex-col gap-2">
          <Button variant="hero" full arrow={!busy} onClick={() => subscribe('pro')} disabled={busy} className={OFF}>
            {busy ? 'One moment…' : 'Go Pro - monthly'}
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="ghost"
              onClick={() => subscribe('season')}
              disabled={busy}
              className={`flex-1 ${OFF}`}
            >
              Season Pass · ₦150,000
            </Button>
            <Button
              variant="ghost"
              onClick={() => subscribe('weekend')}
              disabled={busy}
              className={`flex-1 ${OFF}`}
            >
              Weekend · ₦5,000
            </Button>
          </div>
          <p className="text-[12.5px] leading-snug text-mut">
            Season Pass: 10 months, one payment (25% off). Weekend: 3 days of everything in Pro.
          </p>
        </div>
      )}
      <form onSubmit={redeem} className={`flex items-end gap-2 ${active ? '' : 'mt-4'}`}>
        <label className="min-w-0 flex-1">
          <span className="t-label block">Promo code</span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Enter a code"
            className="mt-1.5 h-12 w-full rounded-sm border border-bd bg-surface px-3.5 text-[16px] text-ink outline-none placeholder:text-mut focus:border-ink lg:h-11"
          />
        </label>
        <Button type="submit" variant="ghost" disabled={busy || !code.trim()} className={OFF}>
          Redeem
        </Button>
      </form>
      {msg && (
        <p
          role="status"
          className={`mt-3 border-l-[3px] pl-3 text-[13.5px] ${
            failed ? 'border-signal text-signal-ink' : 'border-hit text-ink'
          }`}
        >
          {msg}
        </p>
      )}
    </div>
  )
}
