'use client'

import { useEffect, useRef, useState } from 'react'
import { track } from '@vercel/analytics'
import { mixCaption, shareHref, type ShareTarget } from '@/lib/mix'

export default function ShareBar({ url, count }: { url: string; count: number }) {
  const [copied, setCopied] = useState(false)
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Clear the pending "Copied ✓" reset if the bar unmounts first (e.g. a reshuffle).
  useEffect(() => () => clearTimeout(copiedTimer.current), [])
  // Resolve the native-share button's availability once, after mount (no SSR value).
  const [canNativeShare] = useState(() => typeof navigator !== 'undefined' && 'share' in navigator)
  const caption = mixCaption(count)

  const open = (target: ShareTarget) => {
    track('mix_share', { target, size: count })
    window.open(shareHref(target, url, caption), '_blank', 'noopener,noreferrer')
  }
  const native = async () => {
    track('mix_share', { target: 'native', size: count })
    try {
      await navigator.share({ title: 'PitchOdds · The Mix', text: caption, url })
    } catch {
      /* user dismissed */
    }
  }
  const copy = async () => {
    track('mix_share', { target: 'copy', size: count })
    await navigator.clipboard.writeText(url)
    setCopied(true)
    clearTimeout(copiedTimer.current)
    copiedTimer.current = setTimeout(() => setCopied(false), 1500)
  }

  // Ghost buttons at the 44px touch height (the shared `sm` button is 36).
  const btn =
    'press t-btn inline-flex h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-sm border border-bd px-3.5 pt-[0.14em] text-[16px] text-ink hover:border-ink'
  return (
    <div className="mt-6">
      <div className="t-label">Share this Mix</div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={() => open('x')}>X</button>
        <button type="button" className={btn} onClick={() => open('facebook')}>Facebook</button>
        <button type="button" className={btn} onClick={() => open('whatsapp')}>WhatsApp</button>
        <button type="button" className={btn} onClick={() => open('telegram')}>Telegram</button>
        <button type="button" className={btn} onClick={copy}>
          {/* Re-keyed so the confirmation fades in when the label swaps. */}
          <span key={copied ? 'done' : 'idle'} className="anim-fade">
            {copied ? 'Copied ✓' : 'Copy link'}
          </span>
        </button>
        {canNativeShare && <button type="button" className={btn} onClick={native}>Share…</button>}
      </div>
    </div>
  )
}
