// Framework-neutral event definitions shared by the client tracker (lib/track.ts) and the server
// /api/track route. Deliberately NO 'use client' directive, so the server route can import
// isTrackable without crossing the client boundary.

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
