'use client'

import { useState } from 'react'

// Permanent, user-initiated account deletion. Two taps (arm, then confirm) — destructive
// and irreversible, so no single-click path, but no dark patterns either.
export default function DeleteAccount() {
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const remove = async () => {
    setBusy(true)
    setErr(null)
    try {
      const res = await fetch('/api/account/delete', { method: 'POST' })
      if (!res.ok) throw new Error()
      location.href = '/'
    } catch {
      setErr('Could not delete the account — please try again.')
      setBusy(false)
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-bd bg-surface px-5 py-4">
      <b className="font-display">Delete account</b>
      <p className="mt-1 text-[13px] leading-relaxed text-mut">
        Permanently deletes your account and personal data — email, membership record,
        followed teams and notification devices. This cannot be undone. An active membership
        is not refunded automatically; contact us first if you want a refund.
      </p>
      {!armed ? (
        <button
          onClick={() => setArmed(true)}
          className="mt-3 rounded-full border border-away/60 bg-bg px-4 py-2 text-[13px] font-semibold text-away-ink transition hover:border-away"
        >
          Delete my account
        </button>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={remove}
            disabled={busy}
            className="rounded-full border border-away bg-away px-4 py-2 text-[13px] font-semibold text-white transition disabled:opacity-60"
          >
            {busy ? 'Deleting…' : 'Yes, delete permanently'}
          </button>
          <button
            onClick={() => setArmed(false)}
            disabled={busy}
            className="rounded-full border border-bd bg-bg px-4 py-2 text-[13px] font-semibold text-mut"
          >
            Cancel
          </button>
        </div>
      )}
      {err && <p className="mt-2 text-[13px] text-away-ink">{err}</p>}
    </div>
  )
}
