// The events the native app may report to /api/track/app. The app keeps its own copy of this
// list (mobile/lib/track.ts); an event missing here is dropped by the route, so add it in both.

export const APP_EVENTS = [
  'screen', // a screen came into view; meta.from is the screen before it
  'gate', // a tap on something only members get; meta.what names it
  'buy_tap', // a buy button was pressed; meta.product
  'buy_result', // how the store sheet ended; meta.product, meta.result
  'restore', // "Restore purchases"; meta.found
  'pass_used', // a free Pro pass was redeemed; meta.ok
  'follow', // the star on a team; meta.result
  'copy', // "Copy the list"; meta.what
  'mix_shuffle', // a new Mix set was drawn; meta.size
  'search', // the fixtures search was used (once per run of the app)
  'tour', // the guided tour; meta.action, meta.step
] as const

export type AppEvent = (typeof APP_EVENTS)[number]

const ALLOWED: ReadonlySet<string> = new Set(APP_EVENTS)

export function isAppEvent(event: string): event is AppEvent {
  return ALLOWED.has(event)
}

// Screens are route names, never ids: /match, not /match/537012.
const SCREEN_RE = /^\/[a-z/-]{0,59}$/

export function cleanScreen(v: unknown): string | null {
  return typeof v === 'string' && SCREEN_RE.test(v) ? v : null
}

// The event bag holds a few short labels and numbers. Anything else is dropped, so a field
// added to the app by mistake cannot carry text a reader typed.
export function cleanMeta(v: unknown): Record<string, string | number | boolean> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const out: Record<string, string | number | boolean> = {}
  let n = 0
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (n >= 6) break
    if (!/^[a-z_]{1,20}$/.test(k)) continue
    if (typeof val === 'string') {
      if (!/^[a-z0-9_/.-]{1,40}$/i.test(val)) continue
      out[k] = val
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      out[k] = val
    } else if (typeof val === 'boolean') {
      out[k] = val
    } else {
      continue
    }
    n += 1
  }
  return n > 0 ? out : null
}
