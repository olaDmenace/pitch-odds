'use client'

import { useState } from 'react'

export default function DigestToggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial)
  const [busy, setBusy] = useState(false)
  const toggle = async () => {
    setBusy(true)
    const next = !on
    const res = await fetch('/api/account/digest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: next }),
    })
    if (res.ok) setOn(next)
    setBusy(false)
  }
  return (
    <button
      onClick={toggle}
      disabled={busy}
      role="switch"
      aria-checked={on}
      className={`rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition disabled:opacity-50 ${
        on ? 'border-home bg-home/10 text-home' : 'border-bd bg-bg text-mut'
      }`}
    >
      {on ? 'Weekly digest: on' : 'Weekly digest: off'}
    </button>
  )
}
