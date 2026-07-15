import { supabase } from './supabaseMobile'

// Live match state, straight from Supabase. live_state is public; live_probs is RLS'd to Pro
// members — free users simply get null probs, no branching needed here.

export type LiveState = {
  match_id: number
  status: string
  minute_est: number | null
  home_goals: number
  away_goals: number
}

export type LiveProbs = { p_home: number; p_draw: number; p_away: number }

export type LiveNowItem = LiveState & { home: string; away: string }

export async function liveNow(): Promise<LiveNowItem[]> {
  const { data: states } = await supabase
    .from('live_state')
    .select('match_id, status, minute_est, home_goals, away_goals')
    .in('status', ['IN_PLAY', 'PAUSED'])
    .limit(50)
  const live = (states ?? []) as LiveState[]
  if (live.length === 0) return []
  const ids = live.map((s) => s.match_id)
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
  const byId = new Map((matches ?? []).map((m) => [m.id, m]))
  return live.map((s) => {
    const m = byId.get(s.match_id)
    return {
      ...s,
      home: nm.get(m?.home_team_id ?? -1) ?? '?',
      away: nm.get(m?.away_team_id ?? -1) ?? '?',
    }
  })
}

export async function liveForMatch(
  matchId: number
): Promise<{ state: LiveState | null; probs: LiveProbs | null }> {
  const [{ data: state }, { data: probs }] = await Promise.all([
    supabase
      .from('live_state')
      .select('match_id, status, minute_est, home_goals, away_goals')
      .eq('match_id', matchId)
      .maybeSingle(),
    supabase
      .from('live_probs')
      .select('p_home, p_draw, p_away')
      .eq('match_id', matchId)
      .maybeSingle(),
  ])
  return { state: state as LiveState | null, probs: probs as LiveProbs | null }
}
