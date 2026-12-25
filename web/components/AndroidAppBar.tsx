'use client'

import { useSyncExternalStore } from 'react'
import { PLAY_STORE_URL } from '@/lib/seo'

// A slim "get the app" bar for Android browsers only, beside the Telegram button and clear
// of the tab bar. It is decided in the browser (the pages stay cookie-free and cacheable),
// it is position: fixed so nothing shifts when it appears, and closing or using it puts it
// away for good on that device.
const KEY = 'po-android-app'
let closed = false
const listeners = new Set<() => void>()

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

function shouldShow(): boolean {
  if (closed) return false
  try {
    if (!/Android/i.test(navigator.userAgent)) return false
    if (window.matchMedia('(display-mode: standalone)').matches) return false
    return window.localStorage.getItem(KEY) === null
  } catch {
    return false
  }
}

function putAway() {
  closed = true
  try {
    window.localStorage.setItem(KEY, '1')
  } catch {
    // Private mode: it stays closed for this visit.
  }
  listeners.forEach((fn) => fn())
}

export default function AndroidAppBar() {
  const show = useSyncExternalStore(subscribe, shouldShow, () => false)
  if (!show) return null
  return (
    <div className="fixed bottom-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+12px)] left-4 right-[76px] z-20 flex h-12 items-center gap-1 rounded-full bg-inv pl-4 pr-1 text-on-inv shadow-overlay lg:bottom-6 lg:left-auto lg:right-[84px] lg:w-[340px]">
      <a
        href={PLAY_STORE_URL}
        rel="noopener"
        onClick={putAway}
        aria-label="PitchOdds for Android, free on Google Play"
        className="min-w-0 flex-1 truncate text-[13.5px] font-bold"
      >
        PitchOdds for Android <span className="font-normal opacity-80">· free app</span>
      </a>
      <button
        type="button"
        onClick={putAway}
        aria-label="Close"
        className="press grid h-10 w-10 shrink-0 place-items-center rounded-full text-[18px] leading-none"
      >
        <span aria-hidden="true">&times;</span>
      </button>
    </div>
  )
}
