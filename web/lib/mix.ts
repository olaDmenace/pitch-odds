// Pure, dependency-free Mix helpers (safe to import from server or client).

export const MIX_SIZES = [5, 10, 15, 20] as const
export type MixSize = (typeof MIX_SIZES)[number]
export const MAX_MIX = 20
export type ShareTarget = 'x' | 'facebook' | 'whatsapp'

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
  }
}
