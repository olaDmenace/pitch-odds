import { supabase } from './supabaseMobile'

// Daily Slips, straight from Supabase. RLS does the gating: pending (today's) slips are only
// returned for Pro members; the settled record is public — the honesty contract in table form.

export type SlipLeg = {
  match_id: number
  market: '1x2' | 'ou25' | 'btts'
  pick: 'home' | 'draw' | 'away' | 'over' | 'under' | 'yes' | 'no'
  model_p: number
  book_odds: number
  // 'void': the match was not played, so the leg dropped out and the slip settled on the rest.
  result: 'pending' | 'won' | 'lost' | 'void'
}

export type Slip = {
  id: number
  slip_date: string
  target_odds: number
  legs: SlipLeg[]
  combined_odds: number
  model_prob: number
  status: 'pending' | 'won' | 'lost' | 'void'
  variant?: number | null
  legs_won: number | null
  created_at?: string | null
}

export type MatchLabel = { home: string; away: string }

export async function getSlips(): Promise<{ pending: Slip[]; settled: Slip[] }> {
  const [{ data: pending }, { data: settled }] = await Promise.all([
    supabase
      .from('daily_slips')
      .select('*')
      .eq('status', 'pending')
      .order('slip_date', { ascending: false })
      .order('target_odds')
      .limit(10),
    supabase
      .from('daily_slips')
      .select('*')
      .neq('status', 'pending')
      .order('slip_date', { ascending: false })
      .order('target_odds')
      .limit(60),
  ])
  return { pending: (pending ?? []) as Slip[], settled: (settled ?? []) as Slip[] }
}

export async function slipLabels(slips: Slip[]): Promise<Map<number, MatchLabel>> {
  const ids = [...new Set(slips.flatMap((s) => s.legs.map((l) => l.match_id)))]
  if (ids.length === 0) return new Map()
  const { data: matches } = await supabase
    .from('matches')
    .select('id, home_team_id, away_team_id')
    .in('id', ids)
  const teamIds = [...new Set((matches ?? []).flatMap((m) => [m.home_team_id, m.away_team_id]))]
  const { data: teams } = await supabase
    .from('teams')
    .select('id, name, short_name')
    .in('id', teamIds)
  const nm = new Map((teams ?? []).map((t) => [t.id, t.short_name ?? t.name]))
  return new Map(
    (matches ?? []).map((m) => [
      m.id,
      { home: nm.get(m.home_team_id) ?? '?', away: nm.get(m.away_team_id) ?? '?' },
    ])
  )
}

export function legLabel(leg: SlipLeg, label: MatchLabel | undefined): string {
  const home = label?.home ?? 'Home'
  const away = label?.away ?? 'Away'
  if (leg.market === '1x2') {
    return leg.pick === 'home' ? `${home} to win` : leg.pick === 'away' ? `${away} to win` : 'Draw'
  }
  // Each market the slip builder can pick needs its own branch: BTTS legs used to fall through
  // to the over/under wording and read "Under 2.5 goals" on a 3-2 game.
  if (leg.market === 'btts') {
    return leg.pick === 'yes' ? 'Both teams to score' : 'Both teams to score: no'
  }
  if (leg.market === 'ou25') {
    return leg.pick === 'over' ? 'Over 2.5 goals' : 'Under 2.5 goals'
  }
  return `${String(leg.market)}: ${String(leg.pick)}`
}

// The shape of a pending slip, without its picks (RPC slip_teasers, migration 0042). It is what
// a reader without Pro sees of today's desk: every number is the real one, and no match,
// market or pick comes back.
export type SlipTeaser = {
  id: number
  slip_date: string
  target_odds: number
  variant: number
  combined_odds: number
  model_prob: number
  legs_count: number
  created_at: string
}

export async function getSlipTeasers(): Promise<SlipTeaser[]> {
  try {
    const { data, error } = await supabase.rpc('slip_teasers')
    if (error) return []
    return (data ?? []) as SlipTeaser[]
  } catch {
    return [] // the locked cards are an extra; the screen works without them
  }
}

export function slipTitle(target: number): string {
  if (target === 1) return 'Call of the Day'
  if (target === 2) return 'The Banker'
  return target ? `${target}-odds slip` : 'Best of the day'
}

const shortTitle = (target: number) =>
  target === 2 ? 'The Banker' : target ? `${target}x` : 'Best of the day'

export type DeskReceipt = { won: number; total: number; winners: string[]; publishedAt: string | null }

// "Yesterday on the desk": how the members' slips of the previous UTC day ended, from the
// public settled record. The count is stated whatever it is, 0 of N included. The Call of the
// Day is left out because it was never members-only.
export function yesterdayReceipt(settled: Slip[], now: Date): DeskReceipt | null {
  const day = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10)
  const slips = settled.filter(
    (s) => s.slip_date === day && s.target_odds !== 1 && (s.status === 'won' || s.status === 'lost')
  )
  if (slips.length === 0) return null
  const won = slips.filter((s) => s.status === 'won')
  const stamps = slips.map((s) => s.created_at).filter((c): c is string => !!c).sort()
  return {
    won: won.length,
    total: slips.length,
    winners: won.map((s) => `${shortTitle(s.target_odds)} at ${s.combined_odds.toFixed(2)}`),
    publishedAt: stamps[0] ?? null,
  }
}
