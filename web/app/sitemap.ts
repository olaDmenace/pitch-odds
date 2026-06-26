import type { MetadataRoute } from 'next'
import { getTournamentCodes, getUpcomingFixtures } from '@/lib/queries'

const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.vercel.app').replace(/\/$/, '')

export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()
  const [codes, fixtures] = await Promise.all([getTournamentCodes(), getUpcomingFixtures()])

  const statics: MetadataRoute.Sitemap = ['', '/results', '/calibration', '/about', '/mix'].map(
    (p) => ({
      url: `${SITE}${p}`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: p === '' ? 1 : 0.7,
    }),
  )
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

  return [...statics, ...competitions, ...matches]
}
