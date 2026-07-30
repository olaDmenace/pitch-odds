'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { trackEvent, type TrackMeta } from '@/lib/track'

// Fires a page_view to our own sink on first load and on every client-side navigation.
// Query-only changes (filters) don't change the pathname, so they don't refire here — those are
// counted separately as filter_changed.
//
// The FIRST view of a session also carries the landing context (external referrer + UTM
// params) for the admin audience view. Only the first: that makes referrer counts read as
// sessions-by-source instead of being multiplied by every subsequent navigation.
function landingMeta(): TrackMeta {
  try {
    const key = 'pitchodds:landed'
    if (sessionStorage.getItem(key)) return {}
    sessionStorage.setItem(key, '1')
    const sp = new URLSearchParams(location.search)
    return {
      ref: document.referrer || null,
      us: sp.get('utm_source'),
      um: sp.get('utm_medium'),
      uc: sp.get('utm_campaign'),
    }
  } catch {
    return {}
  }
}

export default function Tracker() {
  const pathname = usePathname()
  useEffect(() => {
    trackEvent('page_view', landingMeta(), pathname)
  }, [pathname])
  return null
}
