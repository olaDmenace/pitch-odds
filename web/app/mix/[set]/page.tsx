import { pageMeta } from '@/lib/seo'
import type { CSSProperties } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getFixturesByIds } from '@/lib/queries'
import { parseSet } from '@/lib/mix'
import MixCard from '@/components/MixCard'
import ShareBar from '@/components/ShareBar'
import SharedMixView from '@/components/SharedMixView'
import Button from '@/components/ui/Button'
import Label from '@/components/ui/Label'

export const revalidate = 3600

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.app'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ set: string }>
}): Promise<Metadata> {
  const { set } = await params
  const n = parseSet(set).length
  // A Mix is any combination of match ids, so there is no end to these URLs: they are made
  // for sharing, not for search. Links on the page are still followed.
  return pageMeta({
    title: `The Mix: ${n} ${n === 1 ? 'match' : 'matches'} rated`,
    description: `A shared PitchOdds Mix: our rating for ${n} ${n === 1 ? 'match' : 'matches'}, with the pick and its probability. Not betting advice.`,
    path: `/mix/${set}`,
    index: false,
  })
}

export default async function SharedMixPage({ params }: { params: Promise<{ set: string }> }) {
  const { set } = await params
  const fixtures = await getFixturesByIds(parseSet(set))

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>The Mix</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>A shared Mix</span>
        </span>
      </h1>
      <p className="t-body-lg anim-rise mt-3 max-w-[60ch] text-mut" style={{ '--delay': '60ms' } as CSSProperties}>
        Our calibrated read on these fixtures - not betting advice.{' '}
        <Link href="/about" className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-4">
          How it works <span aria-hidden="true">&nbsp;&rarr;</span>
        </Link>
      </p>

      {fixtures.length === 0 ? (
        <div className="mt-8 rounded-md bg-bg p-6">
          <div className="t-display-md text-faint" aria-hidden="true">
            00
          </div>
          <p className="mt-2 text-mut">This Mix has kicked off - make a new one.</p>
          <Button href="/mix" variant="signal" arrow className="mt-4">
            Make your own Mix
          </Button>
        </div>
      ) : (
        <>
          <div className="anim-stagger mt-6 grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))]">
            {fixtures.map((f, i) => (
              <MixCard key={f.id} f={f} index={i} />
            ))}
          </div>
          <ShareBar url={`${SITE_URL}/mix/${set}`} count={fixtures.length} />
          <Button href="/mix" variant="signal" arrow className="mt-5">
            Make your own Mix
          </Button>
          <SharedMixView count={fixtures.length} />
        </>
      )}
    </div>
  )
}
