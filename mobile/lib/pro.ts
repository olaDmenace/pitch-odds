import { supabase } from './supabaseMobile'

// Pro entitlement + Pro-only data. The DB function is the single source of truth; signed-out
// users are simply not Pro. Odds stay UI-gated (context-not-advice content, not a secret).
export async function isProUser(): Promise<boolean> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return false
    const { data } = await supabase.rpc('is_pro')
    return data === true
  } catch {
    return false
  }
}

export type BookOdds = {
  bookmaker: string
  x1x2?: { home: number; draw: number; away: number }
  ou25?: { over: number; under: number }
}

export async function getMatchOdds(matchId: number): Promise<BookOdds[]> {
  const { data } = await supabase
    .from('odds')
    .select('bookmaker, market, captured_at, home, draw, away, over, under')
    .eq('match_id', matchId)
    .order('captured_at', { ascending: false })
    .limit(40)
  const byBook = new Map<string, BookOdds>()
  for (const r of data ?? []) {
    const b: BookOdds = byBook.get(r.bookmaker) ?? { bookmaker: r.bookmaker }
    if (r.market === '1x2' && !b.x1x2 && r.home && r.draw && r.away) {
      b.x1x2 = { home: r.home, draw: r.draw, away: r.away }
    }
    if (r.market === 'ou25' && !b.ou25 && r.over && r.under) {
      b.ou25 = { over: r.over, under: r.under }
    }
    byBook.set(r.bookmaker, b)
  }
  return [...byBook.values()].filter((b) => b.x1x2 || b.ou25)
}

// De-vigged average market probabilities across priced books (1X2).
export function marketView(odds: BookOdds[]): { home: number; draw: number; away: number } | null {
  const priced = odds.filter((b) => b.x1x2)
  if (priced.length === 0) return null
  let h = 0,
    d = 0,
    a = 0
  for (const b of priced) {
    const r = [1 / b.x1x2!.home, 1 / b.x1x2!.draw, 1 / b.x1x2!.away]
    const s = r[0] + r[1] + r[2]
    h += r[0] / s / priced.length
    d += r[1] / s / priced.length
    a += r[2] / s / priced.length
  }
  return { home: h, draw: d, away: a }
}
