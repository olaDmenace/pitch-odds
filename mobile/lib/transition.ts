// Card-to-match transition, in JS. Reanimated 4.5 ships shared element transitions behind a
// native feature flag that is off, so the fixture card hands its on-screen rect and the data
// it is already showing to the match screen through this in-memory store. The match header
// then animates from that rect to its own place. A route opened any other way (deep link,
// push notification, hero button) finds nothing here and enters normally.
import type { Fixture } from './api'
import type { Pick } from './lean'

export type Rect = { x: number; y: number; width: number; height: number }
export type MatchSource = { rect: Rect; fixture: Fixture; pick: Pick }

const sources = new Map<number, MatchSource>()

export function setMatchSource(matchId: number, source: MatchSource) {
  sources.clear() // only the card just pressed is ever a valid origin
  sources.set(matchId, source)
}

/** Read and forget: the transition plays once, for the push that set it. */
export function takeMatchSource(matchId: number): MatchSource | null {
  const s = sources.get(matchId) ?? null
  sources.delete(matchId)
  return s
}
