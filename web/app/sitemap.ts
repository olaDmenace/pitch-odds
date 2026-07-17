import type { MetadataRoute } from 'next'
import { getTournamentCodes, getUpcomingFixtures } from '@/lib/queries'

const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.app').replace(/\/$/, '')

export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()
  const [codes, fixtures] = await Promise.all([getTournamentCodes(), getUpcomingFixtures()])

  const statics: MetadataRoute.Sitemap = [
    '',
    '/teams',
    '/scorers',
    '/results',
    '/calibration',
    '/about',
    '/mix',
    '/slips',
    '/terms',
  ].map((p) => ({
    url: `${SITE}${p}`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: p === '' ? 1 : 0.7,
  }))
  // Team pages for sides with an upcoming fixture (the indexable, currently-relevant ones).
  const teamIds = new Set<number>()
  for (const { match } of fixtures) {
    if (match.home_team_id) teamIds.add(match.home_team_id)
    if (match.away_team_id) teamIds.add(match.away_team_id)
  }
  const teamPages: MetadataRoute.Sitemap = [...teamIds].map((tid) => ({
    url: `${SITE}/team/${tid}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.5,
  }))
  const competitions: MetadataRoute.Sitemap = codes.map((c) => ({
    url: `${SITE}/competition/${c}`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.6,
  }))
  // Upcoming match pages are the freshest indexable content; cap to keep the sitemap sane.
  const matches: MetadataRoute.Sitemap = fixtures.slice(0, 1000).map(({ match }) => ({
    url: `${SITE}/match/${match.id}`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.5,
  }))

  return [...statics, ...competitions, ...teamPages, ...matches]
}
