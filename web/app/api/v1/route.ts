import { apiJson, API_DISCLAIMER } from '@/lib/api'

export const revalidate = 1800

export function GET() {
  return apiJson({
    name: 'PitchOdds public API',
    version: 'v1',
    endpoints: {
      fixtures: '/api/v1/fixtures — upcoming fixtures with calibrated probabilities',
      match: '/api/v1/matches/{id} — a single fixture, with top scorelines and reasoning',
    },
    docs: '/about',
    disclaimer: API_DISCLAIMER,
  })
}
