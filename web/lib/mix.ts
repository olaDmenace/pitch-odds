// Pure, dependency-free Mix helpers (safe to import from server or client).

export const MIX_SIZES = [5, 10, 15, 20] as const
export type MixSize = (typeof MIX_SIZES)[number]
// Without Pro a Mix is this many matches; the sizes above are Pro (owner decision 2026-12-09).
// A shared Mix link opens for everyone at whatever size it was made.
export const FREE_MIX_SIZE = 2
export const MAX_MIX = 20
export type ShareTarget = 'x' | 'facebook' | 'whatsapp' | 'telegram'

// A Mix should be a realistic slip — matches kicking off around the same time, not scattered across
// months. The window restricts which fixtures the random pick draws from. All windows are computed
// in the viewer's local time and only ever include future kickoffs.
export type MixWindow = 'today' | 'tomorrow' | 'weekend' | 'week' | 'all'
export const MIX_WINDOWS: { key: MixWindow; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'weekend', label: 'Weekend' },
  { key: 'week', label: 'Next 7 days' },
  { key: 'all', label: 'Any time' },
]

const DAY_MS = 86_400_000
const pad2 = (n: number) => String(n).padStart(2, '0')
const dayKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const addDays = (d: Date, n: number) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

// Local calendar days of the upcoming (or in-progress) weekend, as YYYY-MM-DD keys.
function weekendKeys(now: Date): Set<string> {
  const dow = now.getDay() // 0 Sun .. 6 Sat
  if (dow === 0) return new Set([dayKey(now)]) // Sunday: just today
  if (dow === 6) return new Set([dayKey(now), dayKey(addDays(now, 1))]) // Saturday + Sunday
  const sat = addDays(now, 6 - dow) // Mon–Fri: the coming Sat + Sun
  return new Set([dayKey(sat), dayKey(addDays(sat, 1))])
}

export function inWindow(iso: string, window: MixWindow, now: Date): boolean {
  if (window === 'all') return true
  const d = new Date(iso)
  if (d.getTime() < now.getTime()) return false // already kicked off
  switch (window) {
    case 'today':
      return dayKey(d) === dayKey(now)
    case 'tomorrow':
      return dayKey(d) === dayKey(addDays(now, 1))
    case 'weekend':
      return weekendKeys(now).has(dayKey(d))
    case 'week':
      return d.getTime() <= now.getTime() + 7 * DAY_MS
  }
}

export function windowFixtures<T extends { iso: string }>(
  pool: T[],
  window: MixWindow,
  now: Date,
): T[] {
  return pool.filter((f) => inWindow(f.iso, window, now))
}

// The narrowest window that still holds enough fixtures for a useful Mix — so the page opens on a
// real same-day slip rather than "any time" by default.
export function defaultWindow(pool: { iso: string }[], now: Date, min = 2): MixWindow {
  for (const w of ['today', 'tomorrow', 'weekend', 'week'] as const) {
    if (windowFixtures(pool, w, now).length >= min) return w
  }
  return 'all'
}

// Parse a dash-joined id list: positive integers only, deduped, capped at MAX_MIX.
export function parseSet(set: string): number[] {
  const ids: number[] = []
  for (const part of set.split('-')) {
    const n = Number(part)
    if (Number.isInteger(n) && n > 0 && !ids.includes(n)) ids.push(n)
    if (ids.length >= MAX_MIX) break
  }
  return ids
}

export function encodeSet(ids: number[]): string {
  return ids.slice(0, MAX_MIX).join('-')
}

// Partial Fisher–Yates: returns min(n, items.length) random items. `rand` is injectable for tests.
export function pickRandom<T>(items: T[], n: number, rand: () => number = Math.random): T[] {
  const a = [...items]
  const take = Math.min(n, a.length)
  for (let i = 0; i < take; i++) {
    const j = i + Math.floor(rand() * (a.length - i))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a.slice(0, take)
}

export function mixCaption(n: number): string {
  return `My PitchOdds Mix — calibrated probabilities for ${n} match${n === 1 ? '' : 'es'} (not betting advice)`
}

export function shareHref(target: ShareTarget, url: string, caption: string): string {
  const u = encodeURIComponent(url)
  const t = encodeURIComponent(caption)
  switch (target) {
    case 'x':
      return `https://x.com/intent/post?text=${t}&url=${u}`
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${u}`
    case 'whatsapp':
      return `https://wa.me/?text=${encodeURIComponent(caption + ' ' + url)}`
    case 'telegram':
      // telegram.me (official alias): some ISPs' DNS fails to resolve the short t.me domain.
      return `https://telegram.me/share/url?url=${u}&text=${t}`
  }
}
