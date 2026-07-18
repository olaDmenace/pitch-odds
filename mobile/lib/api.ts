// Thin client for our public API — the app reads PitchOdds data only (same boundary as web).
export const SITE = 'https://pitchodds.app'

export type Fixture = {
  matchId: number
  competitionId: number
  competition: string | null
  utcDate: string
  home: string | null
  away: string | null
  homeCrest: string | null
  awayCrest: string | null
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
}

// Fetch with retry: phones live on flaky networks, and one dropped request must never be
// mistaken for real data (a swallowed failure here used to render as "No upcoming
// fixtures"). Non-OK responses are failures too — an error page is not JSON.
async function getJson(url: string, tries = 3): Promise<Record<string, unknown>> {
  let lastError: unknown
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.json()
    } catch (e) {
      lastError = e
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
    }
  }
  throw lastError
}

export async function getFixtures(): Promise<Fixture[]> {
  const body = await getJson(`${SITE}/api/v1/fixtures`)
  return (body.fixtures as Fixture[]) ?? []
}

export async function getMatch(id: number): Promise<MatchDetail | null> {
  try {
    return (await getJson(`${SITE}/api/v1/matches/${id}`)) as MatchDetail
  } catch {
    return null
  }
}
