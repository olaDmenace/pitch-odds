'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { buttonClass } from './ui/Button'

// One tap -> 24 hours of the full Pro desk. router.refresh() re-renders the server
// components around it, so gated content (pending slips, scoreline board) appears in place.
export default function ProPassButton({ passes }: { passes: number }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  if (passes <= 0) return null
  const redeem = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/account/pass', { method: 'POST' })
      const data = (await res.json()) as { ok?: boolean; reason?: string }
      if (data.ok) {
        router.refresh()
      } else {
        setNote(
          data.reason === 'pass_active'
            ? 'A pass is already running - enjoy it.'
            : 'No passes left.'
        )
      }
    } catch {
      setNote('Something went wrong - try again.')
    }
    setBusy(false)
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-2">
      <button
        type="button"
        onClick={redeem}
        disabled={busy}
        className={`${buttonClass('hero')} disabled:bg-sunken disabled:text-faint`}
      >
        {busy ? 'Unlocking…' : `Use a free Pro pass (${passes} left)`}
      </button>
      {note && (
        <span role="status" className="t-body-sm text-mut">
          {note}
        </span>
      )}
    </span>
  )
}
