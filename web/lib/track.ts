'use client'

// Client-side event tracking with two sinks:
//   1. Vercel Web Analytics (hosted, cookieless) — gives us referrers, geo, top pages for free.
//   2. Our own Supabase table via /api/track — data we own, so we can publish a usage counter
//      the same way we publish the track record.
// Tracking is best-effort: it must NEVER throw into the UI. Page views are sent only to our own
// sink because <Analytics/> already auto-counts page views in Vercel.

import { track } from '@vercel/analytics'

export type TrackMeta = Record<string, string | number | boolean | null>
export type TrackEvent = 'page_view' | 'match_opened' | 'follow_toggled' | 'filter_changed'

const ALLOWED: ReadonlySet<string> = new Set<TrackEvent>([
  'page_view',
  'match_opened',
  'follow_toggled',
  'filter_changed',
])

export function isTrackable(event: string): event is TrackEvent {
  return ALLOWED.has(event)
}

// Ephemeral per-tab id, used only to count distinct visits. Lives in sessionStorage, so it is
// gone when the tab closes — no cross-session or cross-site tracking, no fingerprinting.
function sessionId(): string {
  try {
    const key = 'pitchodds:sid'
    let sid = sessionStorage.getItem(key)
    if (!sid) {
      sid = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)
      sessionStorage.setItem(key, sid)
    }
    return sid
  } catch {
    return ''
  }
}

export function trackEvent(event: TrackEvent, meta: TrackMeta = {}, path?: string): void {
  if (!isTrackable(event)) return

  // 1) Vercel Web Analytics — interactions only (page views are auto-tracked by <Analytics/>).
  if (event !== 'page_view') {
    try {
      track(event, meta)
    } catch {
      /* hosted analytics is best-effort */
    }
  }

  // 2) Our own Supabase sink, through the validating /api/track route. keepalive so the beacon
  //    survives the navigation that match_opened triggers.
  try {
    const body = JSON.stringify({
      event,
      path: path ?? location.pathname,
      session: sessionId(),
      meta,
    })
    void fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* never let tracking break the UI */
  }
}
