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

  const btn =
    'rounded-full border border-bd bg-surface px-3.5 py-1.5 text-[13px] font-semibold text-mut transition hover:text-ink'
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2">
      <span className="mr-1 text-[13px] text-mut">Share this Mix:</span>
      <button className={btn} onClick={() => open('x')}>X</button>
      <button className={btn} onClick={() => open('facebook')}>Facebook</button>
      <button className={btn} onClick={() => open('whatsapp')}>WhatsApp</button>
      <button className={btn} onClick={() => open('telegram')}>Telegram</button>
      <button className={btn} onClick={copy}>{copied ? 'Copied ✓' : 'Copy link'}</button>
      {canNativeShare && <button className={btn} onClick={native}>Share…</button>}
    </div>
  )
}
