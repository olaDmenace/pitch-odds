import type { Metadata } from 'next'
import { getSimCompetitionIds, getTeams, getUpcomingFixtures } from '@/lib/queries'
import { toFixtureVM, type MixFixtureVM } from '@/lib/fixtures'
import MixBoard from '@/components/MixBoard'

export const revalidate = 1800

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.vercel.app'

export const metadata: Metadata = {
  title: 'The Mix',
  description: 'A random handful of upcoming fixtures with our calibrated read. Not betting advice.',
}

export default async function MixPage() {
  const [rows, teams, simIds] = await Promise.all([
    getUpcomingFixtures(),
    getTeams(),
    getSimCompetitionIds(),
  ])
  const pool: MixFixtureVM[] = rows.map(({ match, pred }) => toFixtureVM(match, pred, teams, simIds))

  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">The Mix</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">Surprise me</h1>
      <p className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-mut">
        A random handful of fixtures kicking off in the same window — so the set reads as one slip —
        with our calibrated take. Pick a window, reshuffle, share. Not tips, not betting advice.{' '}
        <a href="/about" className="text-home">How it works →</a>
      </p>
      {pool.length === 0 ? (
        <p className="mt-8 text-mut">No upcoming fixtures with predictions right now. Check back soon.</p>
      ) : (
        <MixBoard pool={pool} baseUrl={SITE_URL} />
      )}
    </div>
  )
}
