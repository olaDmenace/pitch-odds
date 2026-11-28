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
  // A switch with its state written beside it, so colour is never the only signal.
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      role="switch"
      aria-checked={on}
      aria-label="Weekly digest"
      className="press inline-flex min-h-11 shrink-0 items-center gap-2.5 disabled:opacity-60"
    >
      <span
        aria-hidden="true"
        className={`relative block h-7 w-12 rounded-full ${on ? 'bg-inv' : 'bg-sunken'}`}
        style={{ transition: 'background-color var(--dur-fast) linear' }}
      >
        <i
          className={`absolute left-[3px] top-[3px] block h-[22px] w-[22px] rounded-full ${
            on ? 'translate-x-5 bg-on-inv' : 'bg-surface'
          }`}
          style={{ transition: 'transform var(--dur-base) var(--ease-standard)' }}
        />
      </span>
      <span className="t-btn w-8 text-left text-[16px]">{on ? 'On' : 'Off'}</span>
    </button>
  )
}
