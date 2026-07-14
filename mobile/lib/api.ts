// Thin client for our public API — the app reads PitchOdds data only (same boundary as web).
export const SITE = 'https://pitch-odds.vercel.app'

export type Fixture = {
  matchId: number
  competitionId: number
  competition: string | null
  utcDate: string
  home: string | null
  away: string | null
  probabilities: { home: number; draw: number; away: number }
  expectedGoals: { home: number; away: number }
  markets: { over2_5: number; btts: number }
}

export type MatchDetail = Fixture & {
  status: string
  homeId: number | null
  awayId: number | null
  markets: { over2_5: number; under2_5: number; btts: number; bttsNo: number }
  topScorelines: { home: number; away: number; prob: number }[]
  reasoning: string | null
  bookOdds?: {
    bookmaker: string
    x1x2?: { home: number; draw: number; away: number }
    ou25?: { over: number; under: number }
  }[]
}

export async function getFixtures(): Promise<Fixture[]> {
  const res = await fetch(`${SITE}/api/v1/fixtures`)
  const body = await res.json()
  return body.fixtures ?? []
}

export async function getMatch(id: number): Promise<MatchDetail | null> {
  const res = await fetch(`${SITE}/api/v1/matches/${id}`)
  if (!res.ok) return null
  return res.json()
}
