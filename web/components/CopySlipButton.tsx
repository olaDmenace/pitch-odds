'use client'

import { useState } from 'react'

// One-tap copy of a slip as clean text — the honest ceiling of "help users act": the thinking
// travels, the transaction stays wherever the user books (see ROADMAP §3.4).
export default function CopySlipButton({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          setTimeout(() => setDone(false), 1600)
        } catch {
          /* clipboard unavailable (http/permissions) — quietly do nothing */
        }
      }}
      className="rounded-full border border-bd bg-bg px-3 py-1 text-[12px] font-semibold text-mut transition hover:border-home hover:text-ink"
    >
      {done ? 'Copied ✓' : 'Copy slip'}
    </button>
  )
}
