// Device-local "follow" list (competition ids), persisted in localStorage. No accounts, no backend
// — following is just a client-side convenience filter, which keeps the public/no-auth promise.
// Pure helpers here are unit-tested; the React binding lives in the client component.

export const FOLLOWS_KEY = 'pitchodds:followed-comps'

export function parseIds(raw: string | null | undefined): number[] {
  if (!raw) return []
  const out: number[] = []
  for (const part of raw.split(',')) {
    const n = Number(part)
    if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n)
  }
  return out
}

export function serializeIds(ids: number[]): string {
  return ids.join(',')
}

export function toggleId(ids: number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
}
