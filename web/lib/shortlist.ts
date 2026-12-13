// The day's strongest calls: one per match, ranked by how sure the model is.
//
// Every match page shows its own probabilities for free. What this adds is the ranking across
// all leagues, which is the part that takes a person an hour to assemble by hand, and that is
// the Pro feature (owner decision 2026-12-09, docs/ROADMAP.md 1.3i). Same rule as the slip
// builder's candidate legs (model/src/pitchodds/slips.py leg_candidates): the model's most
// likely outcome in each market, never a longshot. The mobile app carries a twin of this
// function: change one, change the other.

import { legLabel, type SlipLeg } from './slipLabel'

export const SHORTLIST_HOURS = 24
export const SHORTLIST_SIZE = 10

export type CallInput = {
  id: number
  compId: number
  iso: string
  home: string
  away: string
  pHome: number
  pDraw: number
  pAway: number
  pOver: number | null
  pBtts: number | null
}

export type StrongCall = {
  id: number
  compId: number
  iso: string
  home: string
  away: string
  market: SlipLeg['market']
  pick: SlipLeg['pick']
  label: string
  p: number
}

type Option = [SlipLeg['market'], SlipLeg['pick'], number]

/** The single most likely outcome the model has for one match, across the markets it rates. */
export function strongestCall(f: CallInput): StrongCall {
  const options: Option[] = [
    ['1x2', 'home', f.pHome],
    ['1x2', 'draw', f.pDraw],
    ['1x2', 'away', f.pAway],
  ]
  if (f.pOver != null) options.push(['ou25', 'over', f.pOver], ['ou25', 'under', 1 - f.pOver])
  if (f.pBtts != null) options.push(['btts', 'yes', f.pBtts], ['btts', 'no', 1 - f.pBtts])
  // First wins a tie, so the 1X2 call is preferred over a goals market at the same number.
  const [market, pick, p] = options.reduce((best, o) => (o[2] > best[2] ? o : best))
  return {
    id: f.id,
    compId: f.compId,
    iso: f.iso,
    home: f.home,
    away: f.away,
    market,
    pick,
    p,
    label: legLabel(
      { match_id: f.id, market, pick, model_p: p, book_odds: 0, result: 'pending' },
      { home: f.home, away: f.away }
    ),
  }
}

/** The `limit` strongest calls among matches kicking off within SHORTLIST_HOURS of `now`. */
export function strongestCalls<T extends CallInput>(
  fixtures: T[],
  now: Date,
  limit: number = SHORTLIST_SIZE
): StrongCall[] {
  const from = now.getTime()
  const to = from + SHORTLIST_HOURS * 3_600_000
  return fixtures
    .filter((f) => {
      const t = new Date(f.iso).getTime()
      return t >= from && t <= to
    })
    .map(strongestCall)
    .sort((a, b) => b.p - a.p || a.iso.localeCompare(b.iso) || a.id - b.id)
    .slice(0, limit)
}

/** The ranked list as plain text, for a member to paste wherever they keep their picks. */
export function callsCopyText(calls: StrongCall[]): string {
  const lines = calls.map(
    (c, i) => `${i + 1}. ${c.home} v ${c.away}: ${c.label} (${Math.round(c.p * 100)}%)`
  )
  const foot = 'Probabilities, not betting advice. 18+. pitchodds.app'
  return ['PitchOdds top calls', ...lines, '', foot].join('\n')
}
