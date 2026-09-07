import { supabase } from './supabaseMobile'

// Daily Slips, straight from Supabase. RLS does the gating: pending (today's) slips are only
// returned for Pro members; the settled record is public — the honesty contract in table form.

export type SlipLeg = {
  match_id: number
  market: '1x2' | 'ou25'
  pick: 'home' | 'draw' | 'away' | 'over' | 'under'
  model_p: number
  book_odds: number
  result: 'pending' | 'won' | 'lost'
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
  return leg.pick === 'over' ? 'Over 2.5 goals' : 'Under 2.5 goals'
}
