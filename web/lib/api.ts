// Shared response helper for the read-only public API. The data served is exactly what the site
// already shows (public, anon-read), just as stable JSON. CDN-cached and CORS-open so others can
// embed or build on our calibrated probabilities — the transparency thesis, made consumable.

export const API_DISCLAIMER =
  'Calibrated pre-match probabilities with shown reasoning and an honest track record. Not betting advice.'

export function apiJson(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      'Access-Control-Allow-Origin': '*',
      // Predictions refresh ~daily and results every few hours; let the CDN absorb the load.
      'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600',
    },
  })
}
