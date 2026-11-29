import { describe, expect, it } from 'vitest'
import { breadcrumbLd, ldJson, matchDescription, matchLd, matchTitle, pageMeta, pickLine, type MatchSeo } from './seo'

const upcoming: MatchSeo = {
  id: 42,
  home: 'Arsenal',
  away: 'Chelsea',
  competition: 'Premier League',
  utcDate: '2026-12-05T15:00:00Z',
  status: 'TIMED',
  homeGoals: null,
  awayGoals: null,
  pred: { pHome: 0.52, pDraw: 0.25, pAway: 0.23, pOver25: 0.55, pBttsYes: 0.58, topScore: { home: 1, away: 1, prob: 0.12 } },
}
const finished: MatchSeo = { ...upcoming, status: 'FINISHED', homeGoals: 2, awayGoals: 1 }

describe('match titles and descriptions', () => {
  it('leads an upcoming match with the search phrase and the date', () => {
    expect(matchTitle(upcoming)).toBe('Arsenal vs Chelsea prediction, Sat 5 Dec 2026')
    const d = matchDescription(upcoming)
    expect(d).toContain('Arsenal 52%, draw 25%, Chelsea 23%')
    expect(d).toContain('Over 2.5 goals 55%')
    expect(d).toContain('Most likely score 1-1.')
  })

  it('leads a finished match with the score and keeps the pre-match numbers', () => {
    expect(matchTitle(finished)).toBe('Arsenal 2-1 Chelsea: result and prediction, Sat 5 Dec 2026')
    expect(matchDescription(finished)).toContain('Our pre-match prediction: Arsenal 52%')
  })

  it('never invents numbers for a fixture that had no call', () => {
    const d = matchDescription({ ...finished, pred: null })
    expect(d).toContain('No pre-match prediction was published')
    expect(d).not.toMatch(/\d+%/)
    expect(pickLine({ ...upcoming, pred: null })).toBeNull()
  })

  it('carries no em dash and makes no promise', () => {
    for (const s of [matchTitle(upcoming), matchDescription(upcoming), matchDescription(finished)]) {
      expect(s).not.toContain('—')
      expect(s.toLowerCase()).not.toMatch(/guarantee|sure win|value bet|tip/)
    }
  })

  it('names the favoured side, or the draw', () => {
    expect(pickLine(upcoming)).toBe('Arsenal to win (52%)')
    const drawish = { ...upcoming, pred: { ...upcoming.pred!, pHome: 0.3, pDraw: 0.38, pAway: 0.32 } }
    expect(pickLine(drawish)).toContain('draw')
  })
})

describe('structured data', () => {
  it('describes the match as a SportsEvent with both teams and its own URL', () => {
    const ld = matchLd(upcoming)
    expect(ld['@type']).toBe('SportsEvent')
    expect(ld.url).toBe('https://pitchodds.app/match/42')
    expect(ld.homeTeam.name).toBe('Arsenal')
    expect(ld.eventStatus).toBe('https://schema.org/EventScheduled')
    expect(matchLd({ ...upcoming, status: 'POSTPONED' }).eventStatus).toBe('https://schema.org/EventPostponed')
  })

  it('builds absolute, numbered breadcrumbs', () => {
    const ld = breadcrumbLd([['Fixtures', '/'], ['Arsenal vs Chelsea', '/match/42']])
    expect(ld.itemListElement[1]).toMatchObject({ position: 2, item: 'https://pitchodds.app/match/42' })
  })

  it('cannot be closed early by text from the database', () => {
    expect(ldJson({ a: '</script><script>alert(1)' })).not.toContain('</script>')
  })
})

describe('pageMeta', () => {
  it('gives every page its own canonical URL and share title', () => {
    const m = pageMeta({ title: 'Results', description: 'd', path: '/results' })
    expect(m.alternates?.canonical).toBe('/results')
    expect(m.openGraph).toMatchObject({ title: 'Results', url: '/results', siteName: 'PitchOdds' })
    expect(m.robots).toBeUndefined()
  })

  it('can keep a page out of the index while its links are followed', () => {
    expect(pageMeta({ title: 't', description: 'd', path: '/x', index: false }).robots).toEqual({ index: false, follow: true })
  })
})
