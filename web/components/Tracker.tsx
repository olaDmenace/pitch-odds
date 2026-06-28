'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { trackEvent } from '@/lib/track'

// Fires a page_view to our own sink on first load and on every client-side navigation.
// Query-only changes (filters) don't change the pathname, so they don't refire here — those are
// counted separately as filter_changed.
export default function Tracker() {
  const pathname = usePathname()
  useEffect(() => {
    trackEvent('page_view', {}, pathname)
  }, [pathname])
  return null
}
