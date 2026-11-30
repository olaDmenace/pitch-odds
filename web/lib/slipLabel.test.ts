import { describe, expect, it } from 'vitest'
import { legLabel, type SlipLeg } from './slipLabel'

const leg = (market: string, pick: string) =>
  ({ match_id: 1, market, pick, model_p: 0.6, book_odds: 1.5, result: 'won' }) as SlipLeg
const teams = { home: 'Ajax', away: 'PSV' }

describe('legLabel', () => {
  it('names 1X2 picks with the team', () => {
    expect(legLabel(leg('1x2', 'home'), teams)).toBe('Ajax to win')
    expect(legLabel(leg('1x2', 'away'), teams)).toBe('PSV to win')
    expect(legLabel(leg('1x2', 'draw'), teams)).toBe('Draw')
  })

  it('names over/under picks', () => {
    expect(legLabel(leg('ou25', 'over'), teams)).toBe('Over 2.5 goals')
    expect(legLabel(leg('ou25', 'under'), teams)).toBe('Under 2.5 goals')
  })

  // Regression: BTTS legs used to fall through to the over/under branch and read
  // "Under 2.5 goals", so a 3-2 game showed as a winning "Under" leg.
  it('names both-teams-to-score picks, never as over/under', () => {
    expect(legLabel(leg('btts', 'yes'), teams)).toBe('Both teams to score')
    expect(legLabel(leg('btts', 'no'), teams)).toBe('Both teams to score: no')
  })

  it('does not borrow a known label for an unknown market', () => {
    expect(legLabel(leg('corners', 'over'), teams)).toBe('corners: over')
  })
})
