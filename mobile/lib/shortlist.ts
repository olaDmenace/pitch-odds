import type { Fixture } from './api'

// The day's strongest calls, ranked. MUST match web/lib/shortlist.ts: for each fixture kicking
// off in the next 24 hours, take the model's most likely outcome in each market it publishes
// (1X2, over/under 2.5, both teams to score), keep the single most likely one per match, and
// rank the matches by that probability. Presentation of numbers already on every match page;
// the ranking is the Pro part.

export const SHORTLIST_WINDOW_MS = 24 * 3_600_000
export const SHORTLIST_SIZE = 10

export type CallMarket = '1x2' | 'ou25' | 'btts'
export type StrongCall = {
  fixture: Fixture
  market: CallMarket
  pick: 'home' | 'draw' | 'away' | 'over' | 'under' | 'yes' | 'no'
  p: number
  /** The call in words, e.g. "Arsenal win" or "Over 2.5 goals". */
  label: string
}

function best(f: Fixture): StrongCall {
  const { home, draw, away } = f.probabilities
  const out: StrongCall[] = []
  if (home >= draw && home >= away) {
    out.push({ fixture: f, market: '1x2', pick: 'home', p: home, label: `${f.home ?? 'Home'} win` })
  } else if (away >= draw) {
    out.push({ fixture: f, market: '1x2', pick: 'away', p: away, label: `${f.away ?? 'Away'} win` })
  } else {
    out.push({ fixture: f, market: '1x2', pick: 'draw', p: draw, label: 'Draw' })
  }
  const over = f.markets?.over2_5
  if (typeof over === 'number') {
    out.push(
      over >= 0.5
        ? { fixture: f, market: 'ou25', pick: 'over', p: over, label: 'Over 2.5 goals' }
        : { fixture: f, market: 'ou25', pick: 'under', p: 1 - over, label: 'Under 2.5 goals' }
    )
  }
  const btts = f.markets?.btts
  if (typeof btts === 'number') {
    out.push(
      btts >= 0.5
        ? { fixture: f, market: 'btts', pick: 'yes', p: btts, label: 'Both teams to score' }
        : { fixture: f, market: 'btts', pick: 'no', p: 1 - btts, label: 'Both teams to score: no' }
    )
  }
  // Ties go to the earlier market (1X2 first), which is the order they were pushed in.
  return out.reduce((a, b) => (b.p > a.p ? b : a), out[0])
}

export function strongestCalls(fixtures: Fixture[], now: Date, limit = SHORTLIST_SIZE): StrongCall[] {
  const from = now.getTime()
  const to = from + SHORTLIST_WINDOW_MS
  return fixtures
    .filter((f) => {
      const t = new Date(f.utcDate).getTime()
      return t >= from && t <= to
    })
    .map(best)
    .sort((a, b) => b.p - a.p || new Date(a.fixture.utcDate).getTime() - new Date(b.fixture.utcDate).getTime())
    .slice(0, limit)
}

/** The ranked list as plain text, for a member to paste wherever they keep their picks. */
export function callsCopyText(calls: StrongCall[]): string {
  const lines = calls.map(
    (c, i) => `${i + 1}. ${c.fixture.home} v ${c.fixture.away}: ${c.label} (${Math.round(c.p * 100)}%)`
  )
  const foot = 'Probabilities, not betting advice. 18+. pitchodds.app'
  return ['PitchOdds strongest calls', ...lines, '', foot].join('\n')
}
