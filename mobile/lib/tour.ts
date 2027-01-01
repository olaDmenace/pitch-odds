// The guided tour: a short walk round the app for a new user, in plain words.
//
// Pure JS on purpose (no tooltip library, no native module), so it reaches installed
// binaries over the air. Screens mark the things worth pointing at with `tourRef(id)` or
// <TourAnchor id>; components/Tour.tsx draws the dimmed overlay and the caption.
//
// Copy rules: everyday words, one idea per step, no promise of winning, and never the
// website as a place to pay (docs/STORE.md).
import { useSyncExternalStore } from 'react'
import { Platform, type View } from 'react-native'
import { iapAvailable, STORE_ACCOUNT } from './iap'
import { track } from './track'

// Kickoff alerts are not confirmed to arrive on Android yet (docs/STORE.md, "Push on
// Android"), so the tour does not promise them there. Drop this once they are.
const KICKOFF_ALERTS = Platform.OS !== 'android'

export type TourScreen = 'fixtures' | 'match' | 'account'

export type TourStep = {
  /** The anchor to light up. A step whose anchor is not on screen shows its text alone. */
  anchor: string
  /** Where the step happens. `match` opens the match registered by the Fixtures screen. */
  screen: TourScreen
  text: () => string
}

export const TOUR_STEPS: TourStep[] = [
  {
    anchor: 'match',
    screen: 'fixtures',
    text: () => 'This is one match. The percentage shows how likely our pick is. Tap a match to see more.',
  },
  {
    anchor: 'search',
    screen: 'fixtures',
    text: () => 'Looking for a team? Search here, or pick a league.',
  },
  {
    anchor: 'follow',
    screen: 'match',
    text: () =>
      'Got a favourite team? Open one of its matches and tap the star by its name. You need a free account.' +
      (KICKOFF_ALERTS ? ' Pro members get an alert before kickoff.' : ''),
  },
  {
    anchor: 'tab-mix',
    screen: 'fixtures',
    text: () => 'Want ideas? The Mix gives you a random set of matches with our pick for each.',
  },
  {
    anchor: 'tab-slips',
    screen: 'fixtures',
    text: () => 'Our best picks for today are here. Some are free. The ones marked Pro are locked.',
  },
  {
    anchor: 'tab-results',
    screen: 'fixtures',
    text: () => 'Check how we did. Every pick is marked right or wrong.',
  },
  {
    anchor: 'pro',
    screen: 'account',
    text: () =>
      iapAvailable()
        ? `Turn on Pro here. Sign in to get 3 free Pro passes, or buy Pro with your ${STORE_ACCOUNT}.`
        : 'Turn on Pro here. Sign in with your email to get 3 free Pro passes.',
  },
]

// ---- state: the current step, or null when no tour is running ----
let step: number | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function startTour() {
  step = 0
  track('tour', { action: 'start' })
  emit()
}
/** Leaving early: Skip, or the Android back button. */
export function endTour() {
  if (step === null) return
  track('tour', { action: 'skip', step: step + 1 })
  step = null
  emit()
}
export function nextTourStep() {
  if (step === null) return
  const last = step + 1 >= TOUR_STEPS.length
  if (last) track('tour', { action: 'done' })
  step = last ? null : step + 1
  emit()
}
/** Index of the running step, or null. */
export function useTourStep(): number | null {
  return useSyncExternalStore(subscribe, () => step)
}
/** True while the running step lights up `anchor`. */
export function useTourAt(anchor: string): boolean {
  const i = useTourStep()
  return i !== null && TOUR_STEPS[i].anchor === anchor
}

// ---- anchors: the views a step can point at ----
const anchors = new Map<string, View>()
const refs = new Map<string, (node: View | null) => void | (() => void)>()

/** A stable ref callback that registers the view it is attached to under `id`. */
export function tourRef(id: string) {
  let ref = refs.get(id)
  if (!ref) {
    ref = (node) => {
      if (!node) return
      anchors.set(id, node)
      // Two screens may offer the same anchor in turn; only the owner may remove it.
      return () => {
        if (anchors.get(id) === node) anchors.delete(id)
      }
    }
    refs.set(id, ref)
  }
  return ref
}
export function tourAnchor(id: string): View | undefined {
  return anchors.get(id)
}

// The match the "follow a team" step opens: the first one on the Fixtures screen.
let tourMatchId: number | null = null
export function setTourMatch(id: number | null) {
  tourMatchId = id
}
export function getTourMatch(): number | null {
  return tourMatchId
}
