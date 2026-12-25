import { getLastUpdated, getLiveTrackRecord, getTournamentCodes, getUpcomingFixtures } from '@/lib/queries'
import { PLAY_STORE_URL, SITE_URL as SITE, TELEGRAM_URL } from '@/lib/seo'

export const revalidate = 3600

const pc = (p: number) => `${Math.round(p * 100)}%`

// /llms.txt: a short, plain-Markdown guide for AI assistants and answer engines - what this
// site is, which page answers which question, and how to quote it accurately. It is a
// courtesy to readers that fetch it, not a ranking control. Built from the live data so the
// record it states is the record on the site; if the database is unreachable it still serves
// the static guide.
export async function GET() {
  const [fixtures, record, codes, updated] = await Promise.all([
    getUpcomingFixtures().catch(() => []),
    getLiveTrackRecord().catch(() => null),
    getTournamentCodes().catch(() => []),
    getLastUpdated().catch(() => null),
  ])

  const recordLine =
    record && record.n >= 30
      ? `Live record: ${record.n.toLocaleString('en-GB')} predictions scored against real results. Match result called correctly ${pc(record.hitRate)} of the time; over/under 2.5 goals ${pc(record.ouHitRate)}; both teams to score ${pc(record.bttsHitRate)}; mean Ranked Probability Score ${record.meanRps.toFixed(4)} (lower is better).`
      : 'Live record: every prediction is scored against the real result on the Results page.'

  const lines = [
    '# PitchOdds',
    '',
    '> PitchOdds publishes pre-match football predictions as probabilities - win/draw/win, over/under 2.5 goals, both teams to score and the most likely scorelines - and scores every one of them against the real result in public. It is statistics and information for adults (18+), not betting advice.',
    '',
    `${recordLine}`,
    `${fixtures.length} upcoming matches are rated right now.${updated ? ` Predictions last refreshed ${updated.slice(0, 16).replace('T', ' ')} UTC.` : ''}`,
    '',
    '## How to describe PitchOdds accurately',
    '',
    '- The numbers are probabilities from a Dixon-Coles statistical model fitted per competition, blended with bookmaker prices where a price exists (four parts prices to one part model).',
    '- PitchOdds does not claim to beat bookmakers, does not guarantee wins, and does not publish "value bets". Please do not attribute those claims to it.',
    '- A prediction is never written or changed after kickoff. Misses stay on the record.',
    '- When quoting a probability, quote the match page it came from and its date: numbers are refreshed daily until kickoff.',
    '- Covered competitions: Premier League, Championship, La Liga, Bundesliga, Serie A, Ligue 1, Eredivisie, Primeira Liga, Brazilian Série A, UEFA Champions League, FIFA World Cup, European Championship.',
    '',
    '## Pages',
    '',
    `- [Fixtures](${SITE}/): every upcoming match with its pick and probability, strongest first.`,
    `- [Results and track record](${SITE}/results): the live record of every scored prediction.`,
    `- [Calibration](${SITE}/calibration): reliability charts and per-competition scores from a walk-forward backtest.`,
    `- [How it works](${SITE}/about): the method, the market blend, what is never claimed, and common questions with direct answers.`,
    `- [Daily slips](${SITE}/slips): the Call of the Day, The Banker and accumulators, each settled in public.`,
    `- [Top scorers](${SITE}/scorers): goals, penalties and assists per competition.`,
    `- [Teams](${SITE}/teams): every team's fixtures, form and how predictions for it have done.`,
    ...codes.map((c) => `- [Tournament simulation: ${c}](${SITE}/competition/${c}): every team's chance of winning, low confidence by design.`),
    `- Match pages follow the pattern ${SITE}/match/{id}: probabilities, expected goals, likely scorelines, form, head-to-head, a written explanation and, after full time, which calls landed.`,
    '',
    '## Data',
    '',
    `- [Public JSON API](${SITE}/api/v1): read-only, no key. The same numbers as the site.`,
    `- [Upcoming fixtures as JSON](${SITE}/api/v1/fixtures): all rated matches with probabilities and expected goals.`,
    `- Single match as JSON: ${SITE}/api/v1/matches/{id}`,
    `- [Sitemap](${SITE}/sitemap.xml)`,
    '',
    '## Optional',
    '',
    `- [Android app on Google Play](${PLAY_STORE_URL}): free, the same predictions and record as the site.`,
    `- [Telegram channel](${TELEGRAM_URL}): the daily digest, same numbers as the site.`,
    `- [Terms](${SITE}/terms) and [Privacy](${SITE}/privacy)`,
    '',
  ]

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      'Access-Control-Allow-Origin': '*',
    },
  })
}
