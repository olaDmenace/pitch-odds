'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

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
            ? 'A pass is already running — enjoy it.'
            : 'No passes left.'
        )
      }
    } catch {
      setNote('Something went wrong — try again.')
    }
    setBusy(false)
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        onClick={redeem}
        disabled={busy}
        className="rounded-full border border-home bg-home px-4 py-2 text-[13px] font-semibold text-black transition hover:opacity-90 disabled:opacity-50"
      >
        {busy ? 'Unlocking…' : `Use a free Pro pass (${passes} left)`}
      </button>
      {note && <span className="text-[12px] text-mut">{note}</span>}
    </span>
  )
}
