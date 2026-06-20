import { cache } from 'react'
import { supabase } from './supabase'
import type { Competition, Match, Prediction, Team } from './types'

export const getCompetitions = cache(async (): Promise<Map<number, Competition>> => {
  const { data } = await supabase().from('competitions').select('*')
  return new Map((data ?? []).map((c) => [c.id, c as Competition]))
})

export const getTeams = cache(async (): Promise<Map<number, Team>> => {
  const { data } = await supabase().from('teams').select('*')
  return new Map((data ?? []).map((t) => [t.id, t as Team]))
})

export type FixtureRow = { match: Match; pred: Prediction }

// Upcoming matches that have a prediction, newest prediction per match.
export const getUpcomingFixtures = cache(async (): Promise<FixtureRow[]> => {
  const db = supabase()
  const { data: matches } = await db
    .from('matches')
    .select('*')
    .in('status', ['SCHEDULED', 'TIMED'])
    .order('utc_date', { ascending: true })
    .limit(500)
  const ids = (matches ?? []).map((m) => m.id)
  if (ids.length === 0) return []
  const { data: preds } = await db
    .from('predictions')
    .select('*')
    .in('match_id', ids)
    .order('created_at', { ascending: false })
  const latest = new Map<number, Prediction>()
  for (const p of preds ?? []) if (!latest.has(p.match_id)) latest.set(p.match_id, p as Prediction)
  return (matches ?? [])
    .filter((m) => latest.has(m.id))
    .map((m) => ({ match: m as Match, pred: latest.get(m.id)! }))
})

export type FinishedMatch = {
  home_team_id: number | null
  away_team_id: number | null
  home_goals: number
  away_goals: number
  utc_date: string
  competition_id: number
}

// Last-5 finished matches for a team in a competition, before a date (most recent first).
export const getRecentForm = cache(
  async (competitionId: number, teamId: number, beforeIso: string): Promise<FinishedMatch[]> => {
    const { data } = await supabase()
      .from('matches')
      .select('home_team_id, away_team_id, home_goals, away_goals, utc_date, competition_id')
      .eq('competition_id', competitionId)
      .eq('status', 'FINISHED')
      .lt('utc_date', beforeIso)
      .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
      .order('utc_date', { ascending: false })
      .limit(5)
    return (data ?? []) as FinishedMatch[]
  }
)

// Recent finished meetings between two teams (most recent first).
export const getH2H = cache(
  async (aId: number, bId: number, beforeIso: string): Promise<FinishedMatch[]> => {
    const { data } = await supabase()
      .from('matches')
      .select('home_team_id, away_team_id, home_goals, away_goals, utc_date, competition_id')
      .eq('status', 'FINISHED')
      .lt('utc_date', beforeIso)
      .or(
        `and(home_team_id.eq.${aId},away_team_id.eq.${bId}),and(home_team_id.eq.${bId},away_team_id.eq.${aId})`
      )
      .order('utc_date', { ascending: false })
      .limit(6)
    return (data ?? []) as FinishedMatch[]
  }
)

export const getMatchWithPrediction = cache(
  async (id: number): Promise<FixtureRow | null> => {
    const db = supabase()
    const { data: match } = await db.from('matches').select('*').eq('id', id).single()
    if (!match) return null
    const { data: preds } = await db
      .from('predictions')
      .select('*')
      .eq('match_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
    if (!preds || preds.length === 0) return null
    return { match: match as Match, pred: preds[0] as Prediction }
  }
)
