import type { Metadata } from 'next'
import Link from 'next/link'
import Label from '@/components/ui/Label'
import SponsoredNotice from '@/components/SponsoredNotice'
import { published } from '@/lib/sponsored'
import { matchDay, pageMeta } from '@/lib/seo'

export const revalidate = 86400

const articles = published()

export const metadata: Metadata = pageMeta({
  title: 'Sponsored articles',
  description:
    'Paid articles from companies in football data and analysis, each labelled with its sponsor. Sponsors have no say over PitchOdds predictions or the public record.',
  path: '/sponsored',
  // An empty section has nothing for a search engine to index.
  index: articles.length > 0,
})

export default function SponsoredIndexPage() {
  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Paid placements</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Sponsored articles</span>
        </span>
      </h1>

      <div className="mt-6 max-w-[70ch]">
        <SponsoredNotice />
      </div>

      {articles.length === 0 ? (
        <p className="mt-8 max-w-[62ch] leading-relaxed text-mut">
          There are no sponsored articles at the moment. To ask about one, email{' '}
          <a href="mailto:contact@pitchodds.app" className="text-signal-ink underline underline-offset-2">
            contact@pitchodds.app
          </a>
          .
        </p>
      ) : (
        <ul className="mt-8 grid max-w-[70ch]">
          {articles.map((a) => (
            <li key={a.slug} className="border-t border-bd py-5">
              <Label>
                Sponsored by {a.sponsor.name} · {matchDay(a.publishedAt)}
              </Label>
              <h2 className="t-display-sm mt-1.5">
                <Link href={`/sponsored/${a.slug}`} className="hover:text-signal-ink">
                  {a.title}
                </Link>
              </h2>
              <p className="mt-1.5 leading-relaxed text-mut">{a.summary}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
