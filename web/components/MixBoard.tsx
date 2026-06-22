'use client'

import { useState } from 'react'
import { track } from '@vercel/analytics'
import type { MixFixtureVM } from '@/lib/fixtures'
import { MIX_SIZES, type MixSize, encodeSet, pickRandom } from '@/lib/mix'
import MixCard from './MixCard'
import ShareBar from './ShareBar'

export default function MixBoard({ pool, baseUrl }: { pool: MixFixtureVM[]; baseUrl: string }) {
  const [size, setSize] = useState<MixSize>(5)
  const [shown, setShown] = useState<MixFixtureVM[]>(() => pickRandom(pool, 5))

  const reshuffle = (next: MixSize) => {
    setSize(next)
    setShown(pickRandom(pool, next))
    track('mix_surprise', { size: next })
  }

  const url = `${baseUrl}/mix/${encodeSet(shown.map((f) => f.id))}`

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {MIX_SIZES.map((n) => (
          <button
            key={n}
            disabled={n > pool.length && pool.length > 0}
            onClick={() => reshuffle(n)}
            className={`rounded-full border px-4 py-1.5 text-[13px] font-semibold transition disabled:opacity-40 ${
              size === n ? 'border-home bg-home text-on-home' : 'border-bd bg-surface text-mut hover:text-ink'
            }`}
          >
            {n}
          </button>
        ))}
        <button
          onClick={() => reshuffle(size)}
          className="ml-1 rounded-full border border-bd bg-surface px-4 py-1.5 text-[13px] font-semibold text-ink transition hover:border-home/50"
        >
          ⤮ Surprise me
        </button>
      </div>

      <div className="mt-6 grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))]">
        {shown.map((f) => (
          <MixCard key={f.id} f={f} />
        ))}
      </div>

      {shown.length > 0 && <ShareBar url={url} count={shown.length} />}
    </>
  )
}
