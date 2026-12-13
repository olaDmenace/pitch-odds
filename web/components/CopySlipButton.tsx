'use client'

import { useState } from 'react'
import { buttonClass } from './ui/Button'

// One-tap copy of a slip as clean text — the honest ceiling of "help users act": the thinking
// travels, the transaction stays wherever the user books (see ROADMAP §3.4).
export default function CopySlipButton({
  text,
  tone = 'default',
  label = 'Copy slip',
}: {
  text: string
  tone?: 'default' | 'hero'
  label?: string
}) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          setTimeout(() => setDone(false), 1600)
        } catch {
          /* clipboard unavailable (http/permissions) — quietly do nothing */
        }
      }}
      // 44px tall: a small label inside a full touch target.
      className={`${buttonClass('ghost', 'sm')} h-11! ${
        tone === 'hero' ? 'border-on-hero/40! text-on-hero! hover:border-on-hero!' : ''
      }`}
    >
      <span aria-live="polite">{done ? 'Copied' : label}</span>
    </button>
  )
}
