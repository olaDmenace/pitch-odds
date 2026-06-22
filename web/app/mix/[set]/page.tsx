import type { Metadata } from 'next'
import Link from 'next/link'
import { getFixturesByIds } from '@/lib/queries'
import { parseSet } from '@/lib/mix'
import MixCard from '@/components/MixCard'
import ShareBar from '@/components/ShareBar'
import SharedMixView from '@/components/SharedMixView'

export const revalidate = 1800

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.vercel.app'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ set: string }>
}): Promise<Metadata> {
  const { set } = await params
  const n = parseSet(set).length
  return {
    title: 'The Mix',
    description: `PitchOdds' calibrated read on ${n} ${n === 1 ? 'match' : 'matches'}. Not betting advice.`,
  }
}

export default async function SharedMixPage({ params }: { params: Promise<{ set: string }> }) {
  const { set } = await params
  const fixtures = await getFixturesByIds(parseSet(set))

  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">The Mix</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">A shared Mix</h1>
      <p className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-mut">
        Our calibrated read on these fixtures — not betting advice.{' '}
        <Link href="/about" className="text-home">How it works →</Link>
      </p>

      {fixtures.length === 0 ? (
        <div className="mt-8">
          <p className="text-mut">This Mix has kicked off — make a new one.</p>
          <Link
            href="/mix"
            className="mt-3 inline-block rounded-full border border-home bg-home px-4 py-1.5 text-[13px] font-semibold text-on-home"
          >
            🎲 Make your own Mix
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))]">
            {fixtures.map((f) => (
              <MixCard key={f.id} f={f} />
            ))}
          </div>
          <ShareBar url={`${SITE_URL}/mix/${set}`} count={fixtures.length} />
          <Link href="/mix" className="mt-4 inline-block text-[13px] font-semibold text-home">
            🎲 Make your own Mix →
          </Link>
          <SharedMixView count={fixtures.length} />
        </>
      )}
    </div>
  )
}
