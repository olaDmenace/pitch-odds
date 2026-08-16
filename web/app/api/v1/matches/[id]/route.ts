import { apiJson, API_DISCLAIMER } from '@/lib/api'
import { getCompetitions, getMatchWithPrediction, getTeams } from '@/lib/queries'

export const revalidate = 3600

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const matchId = Number(id)
  if (!Number.isInteger(matchId) || matchId <= 0) {
    return apiJson({ error: 'invalid match id' }, 400)
  }

  const row = await getMatchWithPrediction(matchId)
  if (!row) return apiJson({ error: 'match not found or has no prediction' }, 404)

  const { match: m, pred: p } = row
  const [teams, comps] = await Promise.all([getTeams(), getCompetitions()])
  const name = (tid: number | null) =>
    (tid != null && (teams.get(tid)?.short_name ?? teams.get(tid)?.name)) || null

  return apiJson({
    matchId: m.id,
    competitionId: m.competition_id,
    competition: comps.get(m.competition_id)?.name ?? null,
    utcDate: m.utc_date,
    status: m.status,
    matchday: m.matchday ?? null,
    score:
      m.status === 'FINISHED' && m.home_goals != null && m.away_goals != null
        ? { home: m.home_goals, away: m.away_goals }
        : null,
    home: name(m.home_team_id),
    away: name(m.away_team_id),
    homeId: m.home_team_id,
    awayId: m.away_team_id,
    homeCrest: (m.home_team_id != null && teams.get(m.home_team_id)?.crest_url) || null,
    awayCrest: (m.away_team_id != null && teams.get(m.away_team_id)?.crest_url) || null,
    probabilities: { home: p.p_home, draw: p.p_draw, away: p.p_away },
    expectedGoals: { home: p.lambda_home, away: p.lambda_away },
    markets: {
      over2_5: p.p_over_25,
      under2_5: p.p_under_25,
      btts: p.p_btts_yes,
      bttsNo: p.p_btts_no,
    },
    // Free tier shows the top two scorelines; the full board is a Pro perk (fetched with a
    // session, not from this anonymous endpoint).
    topScorelines: (p.top_scores ?? []).slice(0, 2).map((s) => ({
      home: s.home,
      away: s.away,
      prob: s.prob,
    })),
    reasoning: p.reasoning ?? null,
    updated: p.created_at,
    disclaimer: API_DISCLAIMER,
  })
}
