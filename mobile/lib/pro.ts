import { localProActive } from './iap'
import { supabase } from './supabaseMobile'
import { setTrackPro, track } from './track'

// Pro entitlement + Pro-only data. Two sources, either of which grants access:
//
//  1. the DB function `is_pro` — the source of truth for account-based membership (a paid
//     subscription the webhook granted, or a running free Pro pass);
//  2. the StoreKit receipt on this device — an ANONYMOUS purchase made without an account.
//
// (2) exists because App Review 5.1.1(v) requires membership to be purchasable without
// registering. A signed-out buyer is Pro on the device that holds the receipt; signing in
// aliases the purchase to their account (see `configureIap`) and (1) takes over, which is
// what makes the membership work on their other devices and the website.
//
// Odds stay UI-gated (context-not-advice content, not a secret).
export async function isProUser(): Promise<boolean> {
  const ok = await readPro()
  setTrackPro(ok)
  return ok
}

async function readPro(): Promise<boolean> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user) {
      const { data } = await supabase.rpc('is_pro')
      if (data === true) return true
    }
  } catch {
    /* fall through to the on-device receipt */
  }
  return localProActive()
}

export type PassState = { signedIn: boolean; passes: number; activeUntil: string | null }

// Free Pro passes: 3 per account, each = 24h of the full Pro desk. State read via the
// caller's own profile row (RLS: own-read); redemption goes through the SECURITY DEFINER
// function — the only write path to these columns.
export async function getPassState(): Promise<PassState> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { signedIn: false, passes: 0, activeUntil: null }
    const { data } = await supabase
      .from('profiles')
      .select('pro_passes, pro_pass_until')
      .eq('id', user.id)
      .single()
    return {
      signedIn: true,
      passes: data?.pro_passes ?? 0,
      activeUntil: data?.pro_pass_until ?? null,
    }
  } catch {
    return { signedIn: false, passes: 0, activeUntil: null }
  }
}

export async function redeemProPass(): Promise<{ ok: boolean; reason?: string }> {
  try {
    const { data, error } = await supabase.rpc('redeem_pro_pass')
    if (error) return { ok: false, reason: 'error' }
    const res = data as { ok: boolean; reason?: string }
    track('pass_used', { ok: res.ok === true })
    return res
  } catch {
    return { ok: false, reason: 'error' }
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

export type Scoreline = { home: number; away: number; prob: number }

// Full scoreline board (Pro surface — the anonymous API caps at two). Latest prediction wins.
export async function getTopScores(matchId: number): Promise<Scoreline[]> {
  const { data } = await supabase
    .from('predictions')
    .select('top_scores, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: false })
    .limit(1)
  return ((data?.[0]?.top_scores as Scoreline[] | null) ?? []).slice(0, 8)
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
