import { ldJson } from '@/lib/seo'

// Structured data for search and answer engines. Server-rendered, so it is in the first HTML.
export default function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(data) }} />
}
