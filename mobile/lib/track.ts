import { useEffect } from 'react'
import { Platform } from 'react-native'
import Constants from 'expo-constants'
import { usePathname } from 'expo-router'
import { SITE } from './api'

// Anonymous usage counts, sent to our own server (web/app/api/track/app, table app_usage).
// They answer two questions: which screens and features readers use, and where they meet the
// Pro gate. Nothing here identifies a person: no account id, no email, no device or
// advertising id. SESSION is made up when the app starts and is gone when it closes.
//
// Pure JS on purpose (fetch only, no native module), so it reaches every installed binary
// over the air. Tracking must never throw into the UI or hold up a screen.
//
// Never put anything a reader typed, or a match, team or account id, in `meta`: the server
// drops any value that is not a short label, a number or a boolean (web/lib/appEvents.ts).

// Keep in step with APP_EVENTS in web/lib/appEvents.ts; the route drops anything else.
export type AppEvent =
  | 'screen'
  | 'gate'
  | 'buy_tap'
  | 'buy_result'
  | 'restore'
  | 'pass_used'
  | 'follow'
  | 'copy'
  | 'mix_shuffle'
  | 'search'
  | 'tour'

type Meta = Record<string, string | number | boolean>

const rand = () => Math.random().toString(36).slice(2, 12)
const SESSION = `${rand()}${rand()}`
const VERSION = Constants.expoConfig?.version ?? null
const PLATFORM = Platform.OS

let screen = '/'
let pro: boolean | null = null
const once = new Set<string>()

/** Membership as the app last knew it, so usage can be split into members and everyone else. */
export function setTrackPro(v: boolean) {
  pro = v
}

// /match/537012 -> /match. Route names only, never an id.
function routeName(pathname: string): string {
  const first = pathname.split('/').filter(Boolean)[0]
  return first ? `/${first.toLowerCase()}` : '/'
}

export function track(event: AppEvent, meta?: Meta): void {
  if (__DEV__) return
  if (PLATFORM !== 'ios' && PLATFORM !== 'android') return
  try {
    void fetch(`${SITE}/api/track/app`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event,
        session: SESSION,
        platform: PLATFORM,
        version: VERSION,
        screen,
        pro,
        meta: meta ?? null,
      }),
    }).catch(() => {})
  } catch {
    /* never let tracking break the app */
  }
}

/** Like `track`, but at most once per run of the app for a given key. */
export function trackOnce(key: string, event: AppEvent, meta?: Meta): void {
  if (once.has(key)) return
  once.add(key)
  track(event, meta)
}

/** Mounted once in the root layout: reports each screen as it comes into view. */
export function useScreenTracking(ready: boolean): void {
  const pathname = usePathname()
  useEffect(() => {
    if (!ready) return
    const next = routeName(pathname)
    const from = screen
    screen = next
    // The first screen of a run has nothing before it.
    track('screen', from === next ? undefined : { from })
  }, [pathname, ready])
}
