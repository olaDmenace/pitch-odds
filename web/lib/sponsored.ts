// Sponsored articles: paid placements, published on the web only and always labelled.
//
// Owner decision 2026-12-02 (docs/ROADMAP.md §3.2a). The rules below are what keeps a paid
// article from eroding the rest of the site, so they are enforced in code, not left to memory:
//   - every article names its sponsor and is labelled "Sponsored" wherever it appears;
//   - every link goes to the sponsor's own domain and is rendered rel="sponsored nofollow"
//     (Google's requirement for paid links; an unmarked paid link risks a penalty);
//   - no bookmaker links, bonus or promo codes, or guaranteed-win language;
//   - nothing here touches predictions, slips or the track record, and nothing is served
//     through /api/v1, so the mobile apps never show it.
// An article that breaks a rule fails the build (see `published`).

export type Block = { h: string } | { p: string } | { ul: string[] }

export type SponsoredArticle = {
  slug: string
  title: string
  /** One or two sentences: the meta description and the card text on the index. */
  summary: string
  sponsor: { name: string; domain: string }
  /** ISO date, e.g. '2026-12-10'. */
  publishedAt: string
  /** Body text. Links are written inline as [label](https://sponsor.example/path). */
  body: Block[]
}

// Add an article by appending to this list. Nothing else needs to change: the index, the
// article page, the footer link and the sitemap all read from here.
export const ARTICLES: SponsoredArticle[] = []

// ---------------------------------------------------------------- inline links

export type Inline = { text: string; href?: string }

const LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g

/** Split body text into plain runs and links. */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  let last = 0
  for (const m of text.matchAll(LINK)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) })
    out.push({ text: m[1], href: m[2] })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}

const blockTexts = (b: Block): string[] => ('h' in b ? [b.h] : 'p' in b ? [b.p] : b.ul)

// ---------------------------------------------------------------- the rules

// Wording a paid article may not carry. Mirrors the site's own copy rules (CLAUDE.md,
// "Honesty contract") and the store posture: information, never a promise or an inducement.
const BANNED: [RegExp, string][] = [
  [/guarantee/i, 'guaranteed-win language'],
  [/\bsure\s+(odds|wins?|bets?|tips?)\b/i, '"sure odds" language'],
  [/\b(bonus|promo|promotional|referral|booking)\s+codes?\b/i, 'bonus, promo or booking codes'],
  [/\brisk[- ]free\b/i, '"risk-free" language'],
  [/\bfixed\s+(match|matches|odds|games?)\b/i, '"fixed match" language'],
]

const onDomain = (href: string, domain: string): boolean => {
  try {
    const host = new URL(href).hostname.toLowerCase().replace(/^www\./, '')
    const d = domain.toLowerCase().replace(/^www\./, '')
    return host === d || host.endsWith(`.${d}`)
  } catch {
    return false
  }
}

/** Every way an article breaks the rules; empty when it may be published. */
export function articleProblems(a: SponsoredArticle): string[] {
  const problems: string[] = []
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.slug)) problems.push('slug must be lowercase words joined by hyphens')
  if (!a.title.trim()) problems.push('title is empty')
  if (!a.summary.trim()) problems.push('summary is empty')
  if (!a.sponsor.name.trim() || !a.sponsor.domain.trim()) problems.push('sponsor name and domain are required')
  if (Number.isNaN(Date.parse(a.publishedAt))) problems.push('publishedAt is not a date')
  if (a.body.length === 0) problems.push('body is empty')

  const texts = [a.title, a.summary, ...a.body.flatMap(blockTexts)]
  for (const t of texts) {
    for (const [re, what] of BANNED) if (re.test(t)) problems.push(`contains ${what}: "${t.slice(0, 60)}"`)
    for (const part of parseInline(t)) {
      if (part.href && !onDomain(part.href, a.sponsor.domain)) {
        problems.push(`link leaves the sponsor's domain (${a.sponsor.domain}): ${part.href}`)
      }
    }
  }
  return [...new Set(problems)]
}

/** Articles that may be shown, newest first. Throws (failing the build) if any breaks a rule. */
export function published(articles: SponsoredArticle[] = ARTICLES): SponsoredArticle[] {
  const seen = new Set<string>()
  for (const a of articles) {
    const problems = articleProblems(a)
    if (seen.has(a.slug)) problems.push('duplicate slug')
    seen.add(a.slug)
    if (problems.length) throw new Error(`Sponsored article "${a.slug}" cannot be published: ${problems.join('; ')}`)
  }
  return [...articles].sort((x, y) => y.publishedAt.localeCompare(x.publishedAt))
}

export const getArticle = (slug: string, articles: SponsoredArticle[] = ARTICLES) =>
  published(articles).find((a) => a.slug === slug)
