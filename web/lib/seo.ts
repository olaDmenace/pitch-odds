import type { Metadata } from 'next'

// One place for everything a search engine, an answer engine or a link preview reads.
//
// Why a helper: Next merges metadata shallowly, so a page that sets only `title` inherits the
// root layout's whole `openGraph` object - and every shared link then previews with the home
// page's title and URL. `pageMeta` gives each page its own complete set.

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.app').replace(/\/$/, '')
export const SITE_NAME = 'PitchOdds'
export const TELEGRAM_URL = 'https://telegram.me/pitchOddsPredictions'
// The Android app's public listing (live since 2026-12-25).
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=app.pitchodds.mobile'

export const abs = (path: string) => `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`

type PageMeta = {
  /** Without the site name; the root layout's template appends it. */
  title: string
  description: string
  /** Path from the site root, e.g. `/results`. */
  path: string
  type?: 'website' | 'article'
  /** False keeps the page out of search results while still letting crawlers follow its links. */
  index?: boolean
}

export function pageMeta({ title, description, path, type = 'website', index = true }: PageMeta): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type, siteName: SITE_NAME, locale: 'en_GB', title, description, url: path },
    ...(index ? {} : { robots: { index: false, follow: true } }),
  }
}

// ---------------------------------------------------------------- structured data

/** JSON for a <script type="application/ld+json">, safe against `</script>` in stored text. */
export const ldJson = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c')

export function breadcrumbLd(trail: readonly (readonly [name: string, path: string])[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(([name, path], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: abs(path),
    })),
  }
}

export function faqLd(items: readonly (readonly [question: string, answer: string])[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(([q, a]) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  }
}

// ---------------------------------------------------------------- match pages

const pc = (p: number) => `${Math.round(p * 100)}%`

/** "Sat 29 Nov 2026", always UTC so the server and every crawler agree. */
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// Built by hand: locale formatting differs between Node builds (a comma here, none there).
export const matchDay = (iso: string) => {
  const d = new Date(iso)
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

export type MatchSeo = {
  id: number
  home: string
  away: string
  competition: string
  utcDate: string
  status: string
  homeGoals: number | null
  awayGoals: number | null
  /** Null for the few fixtures that never had a pre-match call. */
  pred: {
    pHome: number
    pDraw: number
    pAway: number
    pOver25: number
    pBttsYes: number
    topScore: { home: number; away: number; prob: number } | null
  } | null
}

const isFinished = (m: MatchSeo) => m.status === 'FINISHED' && m.homeGoals != null && m.awayGoals != null

/** The side the numbers favour, in words: the answer to "who will win X vs Y?". */
export function pickLine(m: MatchSeo): string | null {
  const p = m.pred
  if (!p) return null
  const top = Math.max(p.pHome, p.pDraw, p.pAway)
  if (top === p.pDraw) return `a draw is the single most likely result (${pc(p.pDraw)})`
  return top === p.pHome ? `${m.home} to win (${pc(p.pHome)})` : `${m.away} to win (${pc(p.pAway)})`
}

export function matchTitle(m: MatchSeo): string {
  const day = matchDay(m.utcDate)
  if (isFinished(m)) return `${m.home} ${m.homeGoals}-${m.awayGoals} ${m.away}: result and prediction, ${day}`
  return `${m.home} vs ${m.away} prediction, ${day}`
}

export function matchDescription(m: MatchSeo): string {
  const p = m.pred
  const where = `${m.competition}, ${matchDay(m.utcDate)}`
  if (!p) {
    return isFinished(m)
      ? `${m.home} ${m.homeGoals}-${m.awayGoals} ${m.away} (${where}): result, form and head-to-head. No pre-match prediction was published for this fixture.`
      : `${m.home} vs ${m.away} (${where}): form and head-to-head.`
  }
  const probs = `${m.home} ${pc(p.pHome)}, draw ${pc(p.pDraw)}, ${m.away} ${pc(p.pAway)}`
  const goals = `over 2.5 goals ${pc(p.pOver25)}, both teams to score ${pc(p.pBttsYes)}`
  if (isFinished(m)) {
    return `${m.home} ${m.homeGoals}-${m.awayGoals} ${m.away} (${where}). Our pre-match prediction: ${probs}; ${goals}. See which calls landed and which missed.`
  }
  const score = p.topScore ? ` Most likely score ${p.topScore.home}-${p.topScore.away}.` : ''
  return `${m.home} vs ${m.away} prediction (${where}): ${probs}. ${goals[0].toUpperCase()}${goals.slice(1)}.${score}`
}

/**
 * schema.org SportsEvent. No `location`: we do not hold the venue, and a made-up one is worse
 * than a missing one. The description carries the published probabilities so an answer engine
 * reading only the structured data still gets the actual numbers.
 */
export function matchLd(m: MatchSeo) {
  const url = abs(`/match/${m.id}`)
  const team = (name: string) => ({ '@type': 'SportsTeam', name })
  const status =
    m.status === 'POSTPONED' || m.status === 'SUSPENDED'
      ? 'EventPostponed'
      : m.status === 'CANCELLED'
        ? 'EventCancelled'
        : 'EventScheduled'
  return {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    '@id': `${url}#event`,
    name: `${m.home} vs ${m.away}`,
    url,
    startDate: m.utcDate,
    sport: 'Association football',
    eventStatus: `https://schema.org/${status}`,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    description: matchDescription(m),
    superEvent: { '@type': 'SportsEvent', name: m.competition },
    homeTeam: team(m.home),
    awayTeam: team(m.away),
    competitor: [team(m.home), team(m.away)],
  }
}
