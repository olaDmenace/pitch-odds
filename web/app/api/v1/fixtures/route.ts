import { apiJson, API_DISCLAIMER } from '@/lib/api'
import { getCompetitions, getNextFixture, getTeams, getUpcomingFixtures } from '@/lib/queries'

export const revalidate = 1800

export async function GET() {
  const [rows, teams, comps] = await Promise.all([
    getUpcomingFixtures(),
    getTeams(),
    getCompetitions(),
  ])
  const name = (id: number | null) =>
    (id != null && (teams.get(id)?.short_name ?? teams.get(id)?.name)) || null

  const fixtures = rows.map(({ match: m, pred: p }) => ({
    matchId: m.id,
    competitionId: m.competition_id,
    competition: comps.get(m.competition_id)?.name ?? null,
    utcDate: m.utc_date,
    home: name(m.home_team_id),
    away: name(m.away_team_id),
    homeCrest: (m.home_team_id != null && teams.get(m.home_team_id)?.crest_url) || null,
    awayCrest: (m.away_team_id != null && teams.get(m.away_team_id)?.crest_url) || null,
    probabilities: { home: p.p_home, draw: p.p_draw, away: p.p_away },
    expectedGoals: { home: p.lambda_home, away: p.lambda_away },
    markets: { over2_5: p.p_over_25, btts: p.p_btts_yes },
    updated: p.created_at,
  }))

  // Empty slate (season break): tell clients when football returns so their empty states
  // can explain themselves instead of looking broken.
  const next = fixtures.length === 0 ? await getNextFixture() : null
  return apiJson({
    count: fixtures.length,
    fixtures,
    next: next ? { utcDate: next.utc_date, competition: next.competitionName } : null,
    disclaimer: API_DISCLAIMER,
  })
}
