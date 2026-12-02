import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import JsonLd from '@/components/JsonLd'
import Label from '@/components/ui/Label'
import SponsoredNotice from '@/components/SponsoredNotice'
import { getArticle, parseInline, published, type Block } from '@/lib/sponsored'
import { breadcrumbLd, matchDay, pageMeta } from '@/lib/seo'

// Articles live in the repo, so every page is known at build time; any other slug is a 404.
export const dynamicParams = false
export const generateStaticParams = () => published().map((a) => ({ slug: a.slug }))

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = getArticle((await params).slug)
  if (!article) return {}
  return pageMeta({
    title: `${article.title} (sponsored)`,
    description: article.summary,
    path: `/sponsored/${article.slug}`,
    type: 'article',
  })
}

// Every link in a paid article is marked for search engines as paid, and opens away from us.
function Text({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((part, i) =>
        part.href ? (
          <a
            key={i}
            href={part.href}
            rel="sponsored nofollow noopener"
            target="_blank"
            className="text-signal-ink underline underline-offset-2"
          >
            {part.text}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  )
}

function BodyBlock({ block }: { block: Block }) {
  if ('h' in block) return <h2 className="t-display-sm mt-4 text-ink">{block.h}</h2>
  if ('p' in block) {
    return (
      <p>
        <Text text={block.p} />
      </p>
    )
  }
  return (
    <ul className="grid list-disc gap-1.5 pl-5">
      {block.ul.map((item, i) => (
        <li key={i}>
          <Text text={item} />
        </li>
      ))}
    </ul>
  )
}

export default async function SponsoredArticlePage({ params }: Props) {
  const article = getArticle((await params).slug)
  if (!article) notFound()

  return (
    <article className="wrap pb-16 pt-8 lg:pt-12">
      <JsonLd
        data={breadcrumbLd([
          ['Fixtures', '/'],
          ['Sponsored', '/sponsored'],
          [article.title, `/sponsored/${article.slug}`],
        ])}
      />
      <Label>
        Sponsored by {article.sponsor.name} · {matchDay(article.publishedAt)}
      </Label>
      <h1 className="t-display-lg mt-2 max-w-[22ch]">{article.title}</h1>

      <div className="mt-6 max-w-[70ch]">
        <SponsoredNotice sponsor={article.sponsor.name} />
      </div>

      <div className="mt-8 grid max-w-[70ch] gap-4 leading-relaxed text-mut">
        {article.body.map((block, i) => (
          <BodyBlock key={i} block={block} />
        ))}
      </div>

      <p className="mt-10 text-[13px] text-mut">
        <Link href="/sponsored" className="text-signal-ink underline underline-offset-2">
          All sponsored articles
        </Link>
      </p>
    </article>
  )
}
