'use client'

import { useState } from 'react'
import Button from './ui/Button'
import Label from './ui/Label'

const OFF = 'disabled:border-transparent disabled:bg-sunken disabled:text-faint'

// Permanent, user-initiated account deletion. Two taps (arm, then confirm) - destructive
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
      setErr('Could not delete the account - please try again.')
      setBusy(false)
    }
  }

  return (
    <section aria-label="Delete account" className="mt-8 rounded-md border border-bd p-4 sm:p-5">
      <Label>Danger zone</Label>
      <h2 className="t-display-sm mt-1.5">Delete account</h2>
      <p className="mt-2 text-[13.5px] leading-relaxed text-mut">
        Permanently deletes your account and personal data - email, membership record,
        followed teams and notification devices. This cannot be undone. An active membership
        is not refunded automatically; contact us first if you want a refund.
      </p>
      {!armed ? (
        <Button variant="ghost" onClick={() => setArmed(true)} className="mt-4">
          Delete my account
        </Button>
      ) : (
        <div className="anim-fade mt-4 flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={remove} disabled={busy} className={OFF}>
            {busy ? 'Deleting…' : 'Yes, delete permanently'}
          </Button>
          <Button variant="ghost" onClick={() => setArmed(false)} disabled={busy} className={OFF}>
            Cancel
          </Button>
        </div>
      )}
      {err && (
        <p role="alert" className="mt-3 border-l-[3px] border-signal pl-3 text-[13.5px] text-signal-ink">
          {err}
        </p>
      )}
    </section>
  )
}
