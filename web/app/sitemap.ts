import type { MetadataRoute } from 'next'
import { getLastUpdated, getLiveTrackRecord, getTournamentCodes, getUpcomingFixtures } from '@/lib/queries'
import { SITE_URL as SITE } from '@/lib/seo'
import { published as sponsoredArticles } from '@/lib/sponsored'

export const revalidate = 3600

// lastModified is only useful to a search engine if it is true, so every date here is a real
// one: the last pipeline write for pages that change with the data, the prediction's own
// timestamp for a match. Pages that rarely change carry no date at all.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [codes, fixtures, updated, record] = await Promise.all([
    getTournamentCodes(),
    getUpcomingFixtures(),
    getLastUpdated(),
    getLiveTrackRecord().catch(() => null),
  ])
  const fresh = updated ? new Date(updated) : undefined

  const daily: MetadataRoute.Sitemap = ['', '/results', '/slips', '/top', '/scorers', '/calibration', '/mix'].map((p) => ({
    url: `${SITE}${p}`,
    lastModified: fresh,
    changeFrequency: 'daily',
    priority: p === '' ? 1 : 0.7,
  }))
  const evergreen: MetadataRoute.Sitemap = ['/about', '/teams', '/terms', '/privacy', '/delete-account'].map((p) => ({
    url: `${SITE}${p}`,
    changeFrequency: 'monthly',
    priority: p === '/about' ? 0.7 : 0.3,
  }))

  // Team pages for sides with an upcoming fixture (the indexable, currently-relevant ones).
  const teamIds = new Set<number>()
  for (const { match } of fixtures) {
    if (match.home_team_id) teamIds.add(match.home_team_id)
    if (match.away_team_id) teamIds.add(match.away_team_id)
  }
  const teamPages: MetadataRoute.Sitemap = [...teamIds].map((tid) => ({
    url: `${SITE}/team/${tid}`,
    lastModified: fresh,
    changeFrequency: 'weekly',
    priority: 0.5,
  }))
  const competitions: MetadataRoute.Sitemap = codes.map((c) => ({
    url: `${SITE}/competition/${c}`,
    lastModified: fresh,
    changeFrequency: 'daily',
    priority: 0.6,
  }))
  // Upcoming match pages are the freshest indexable content; cap to keep the sitemap sane.
  const matches: MetadataRoute.Sitemap = fixtures.slice(0, 1000).map(({ match, pred }) => ({
    url: `${SITE}/match/${match.id}`,
    lastModified: new Date(pred.created_at),
    changeFrequency: 'daily',
    priority: 0.6,
  }))
  // Just-finished matches: the page now shows the score beside every call we made, which is
  // what people search for the day after ("X v Y result").
  const upcomingIds = new Set(fixtures.map((f) => f.match.id))
  const settled: MetadataRoute.Sitemap = (record?.recent ?? [])
    .filter((r) => !upcomingIds.has(r.matchId))
    .map((r) => ({ url: `${SITE}/match/${r.matchId}`, changeFrequency: 'monthly', priority: 0.4 }))

  // Paid articles, and their index only while it has something on it.
  const paid = sponsoredArticles()
  const sponsored: MetadataRoute.Sitemap = [
    ...(paid.length ? [{ url: `${SITE}/sponsored`, changeFrequency: 'monthly' as const, priority: 0.2 }] : []),
    ...paid.map((a) => ({
      url: `${SITE}/sponsored/${a.slug}`,
      lastModified: new Date(a.publishedAt),
      changeFrequency: 'yearly' as const,
      priority: 0.2,
    })),
  ]

  return [...daily, ...evergreen, ...competitions, ...teamPages, ...matches, ...settled, ...sponsored]
}
