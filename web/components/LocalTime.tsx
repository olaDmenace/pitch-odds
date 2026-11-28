'use client'

import { useSyncExternalStore } from 'react'

const noop = () => () => {}

// Kickoff in the visitor's own timezone. Pages are statically rendered, so the server can only
// know UTC: it renders that, and the client swaps in local time after hydration.
export default function LocalTime({ iso, withDate = true }: { iso: string; withDate?: boolean }) {
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false
  )
  const d = new Date(iso)
  const date = d.toLocaleDateString(mounted ? undefined : 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: mounted ? undefined : 'UTC',
  })
  const time = d.toLocaleTimeString(mounted ? [] : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: mounted ? undefined : 'UTC',
  })
  return (
    <time dateTime={iso} suppressHydrationWarning className="whitespace-nowrap">
      {withDate ? `${date} · ` : ''}
      {time}
      {mounted ? '' : ' UTC'}
    </time>
  )
}
