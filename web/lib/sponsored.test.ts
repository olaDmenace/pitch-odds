import { describe, expect, it } from 'vitest'
import { ARTICLES, articleProblems, getArticle, parseInline, published, type SponsoredArticle } from './sponsored'

const article = (over: Partial<SponsoredArticle> = {}): SponsoredArticle => ({
  slug: 'reading-form-tables',
  title: 'Reading a form table',
  summary: 'What five results can and cannot tell you.',
  sponsor: { name: 'Example Stats', domain: 'example.com' },
  publishedAt: '2026-12-10',
  body: [{ h: 'Start here' }, { p: 'See the [full guide](https://example.com/guide) for more.' }],
  ...over,
})

describe('parseInline', () => {
  it('splits text into plain runs and links', () => {
    expect(parseInline('See the [guide](https://example.com/g) now.')).toEqual([
      { text: 'See the ' },
      { text: 'guide', href: 'https://example.com/g' },
      { text: ' now.' },
    ])
  })

  it('leaves text without links alone', () => {
    expect(parseInline('No links here.')).toEqual([{ text: 'No links here.' }])
  })
})

describe('articleProblems', () => {
  it('passes a clean article', () => {
    expect(articleProblems(article())).toEqual([])
  })

  it('allows links to the sponsor and its subdomains only', () => {
    const sub = article({ body: [{ p: '[blog](https://blog.example.com/x) and [www](https://www.example.com/)' }] })
    expect(articleProblems(sub)).toEqual([])

    const bookmaker = article({ body: [{ p: 'Bet at [a bookmaker](https://bookmaker.test/signup).' }] })
    expect(articleProblems(bookmaker).join(' ')).toContain("leaves the sponsor's domain")

    // A lookalike host must not pass as the sponsor.
    const lookalike = article({ body: [{ ul: ['[x](https://notexample.com/)'] }] })
    expect(articleProblems(lookalike)).toHaveLength(1)
  })

  it('rejects guaranteed-win, sure-odds and bonus-code wording anywhere in the article', () => {
    expect(articleProblems(article({ title: 'Guaranteed winners this weekend' }))).not.toEqual([])
    expect(articleProblems(article({ summary: 'Sure odds every day.' }))).not.toEqual([])
    expect(articleProblems(article({ body: [{ p: 'Use bonus code WIN100.' }] }))).not.toEqual([])
    expect(articleProblems(article({ body: [{ ul: ['A risk-free first bet'] }] }))).not.toEqual([])
  })

  it('requires a sponsor, a valid slug and a date', () => {
    expect(articleProblems(article({ sponsor: { name: '', domain: '' } }))).not.toEqual([])
    expect(articleProblems(article({ slug: 'Not A Slug' }))).not.toEqual([])
    expect(articleProblems(article({ publishedAt: 'soon' }))).not.toEqual([])
  })
})

describe('published', () => {
  it('orders newest first', () => {
    const a = article({ slug: 'older', publishedAt: '2026-12-01' })
    const b = article({ slug: 'newer', publishedAt: '2026-12-20' })
    expect(published([a, b]).map((x) => x.slug)).toEqual(['newer', 'older'])
    expect(getArticle('older', [a, b])?.slug).toBe('older')
  })

  it('refuses to publish an article that breaks a rule, or a duplicate slug', () => {
    expect(() => published([article({ title: 'Guaranteed profit' })])).toThrow(/cannot be published/)
    expect(() => published([article(), article()])).toThrow(/duplicate slug/)
  })

  // The real list: whatever is committed must be publishable.
  it('every committed article passes the rules', () => {
    expect(() => published(ARTICLES)).not.toThrow()
  })
})
