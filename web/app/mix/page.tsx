import { pageMeta } from '@/lib/seo'
import type { CSSProperties } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getSimCompetitionIds, getTeams, getUpcomingFixtures } from '@/lib/queries'
import { toFixtureVM, type MixFixtureVM } from '@/lib/fixtures'
import MixBoard from '@/components/MixBoard'
import Label from '@/components/ui/Label'

export const revalidate = 3600

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.app'

export const metadata: Metadata = pageMeta({
  title: 'The Mix: build and share a slip of predictions',
  description:
    'Pick a handful of upcoming matches, see our rating for each, and share them as one link. Statistics and information, not betting advice.',
  path: '/mix',
})

export default async function MixPage() {
  const [rows, teams, simIds] = await Promise.all([
    getUpcomingFixtures(),
    getTeams(),
    getSimCompetitionIds(),
  ])
  const pool: MixFixtureVM[] = rows.map(({ match, pred }) => toFixtureVM(match, pred, teams, simIds))

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>The Mix</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Surprise me</span>
        </span>
      </h1>
      <p className="t-body-lg anim-rise mt-3 max-w-[60ch] text-mut" style={{ '--delay': '60ms' } as CSSProperties}>
        A random handful of fixtures kicking off in the same window - so the set reads as one slip -
        with our pick for each and the chance they all land. Pick a window, reshuffle, share. Not
        betting advice.{' '}
        <Link href="/about" className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-4">
          How it works <span aria-hidden="true">&nbsp;&rarr;</span>
        </Link>
      </p>
      {pool.length === 0 ? (
        <div className="mt-8 rounded-md bg-bg p-6">
          <div className="t-display-md text-faint" aria-hidden="true">
            00
          </div>
          <p className="mt-2 text-mut">No upcoming fixtures with predictions right now. Check back soon.</p>
        </div>
      ) : (
        <MixBoard pool={pool} baseUrl={SITE_URL} />
      )}
    </div>
  )
}
