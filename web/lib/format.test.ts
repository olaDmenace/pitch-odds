import { describe, expect, it } from 'vitest'
import {
  bttsCall,
  lean1x2,
  leanExplanation,
  leanStrength,
  leanText,
  overCall,
  pct,
  TIGHT_GAP,
} from './format'

describe('lean1x2', () => {
  it('names a team when one side is a clear favourite', () => {
    const l = lean1x2(0.54, 0.27, 0.19)
    expect(l).toEqual({ side: 'home', p: 0.54, kind: 'team' })
  })

  it('picks away when away is the clear favourite', () => {
    const l = lean1x2(0.2, 0.28, 0.52)
    expect(l.side).toBe('away')
    expect(l.kind).toBe('team')
  })

  it('labels a near-even match "tight" instead of naming the (usually home) argmax', () => {
    // home is the argmax here (0.38) but only 0.04 clear of away — not an honest favourite.
    const l = lean1x2(0.38, 0.34, 0.28)
    expect(l.kind).toBe('tight')
  })

  it('reports a draw only when the draw genuinely leads by the gap', () => {
    const l = lean1x2(0.25, 0.45, 0.3)
    expect(l).toEqual({ side: 'draw', p: 0.45, kind: 'draw' })
  })

  it('treats the gap as a strict threshold (exactly TIGHT_GAP is not tight)', () => {
    const home = 0.4
    const away = home - TIGHT_GAP // gap exactly 0.06
    const l = lean1x2(home, 1 - home - away, away)
    expect(l.kind).toBe('team')
  })
})

describe('leanText', () => {
  it('shows team and percentage for a real favourite', () => {
    expect(leanText('Arsenal', 0.54, 'team')).toBe('Arsenal 54%')
  })

  it('shows the draw with its probability', () => {
    expect(leanText('Draw', 0.45, 'draw')).toBe('Draw 45%')
  })

  it('omits the percentage for a tight match (no misleading single number)', () => {
    expect(leanText('Too close to call', 0.38, 'tight')).toBe('Too close to call')
  })
})

describe('pct', () => {
  it('rounds to whole percent', () => {
    expect(pct(0.544)).toBe('54%')
  })
})

describe('leanExplanation', () => {
  it('names the home lean with all three numbers and makes no causal claim', () => {
    const s = leanExplanation('Arsenal', 'Chelsea', 0.54, 0.27, 0.19, lean1x2(0.54, 0.27, 0.19))
    expect(s).toContain('We lean Arsenal (54%)')
    expect(s).toContain('Chelsea 19%')
    expect(s).not.toContain('home advantage')
  })

  it('names an away lean with all three numbers and makes no causal claim', () => {
    const s = leanExplanation('Burnley', 'Man City', 0.2, 0.28, 0.52, lean1x2(0.2, 0.28, 0.52))
    expect(s).toContain('We lean Man City (52%)')
    expect(s).toContain('Burnley 20%')
    expect(s).not.toContain('home advantage')
    expect(s).not.toContain('away from home')
  })

  it('explains a tight match without naming a winner', () => {
    const s = leanExplanation('A', 'B', 0.38, 0.34, 0.28, lean1x2(0.38, 0.34, 0.28))
    expect(s).toContain('Too close to call')
    expect(s).not.toContain('We lean')
  })

  it('explains a draw-led match', () => {
    const s = leanExplanation('A', 'B', 0.25, 0.45, 0.3, lean1x2(0.25, 0.45, 0.3))
    expect(s).toContain('Evenly matched')
    expect(s).toContain('45%')
  })

  it('frames a sub-50% plurality lean as narrow, not a confident call', () => {
    // home is the clear argmax (0.45 vs 0.30 vs 0.25, margin > TIGHT_GAP) but under half.
    const s = leanExplanation('A', 'B', 0.45, 0.3, 0.25, lean1x2(0.45, 0.3, 0.25))
    expect(s).toContain('narrow favourites')
    expect(s).toContain('under half')
    expect(s).not.toContain('We lean')
  })

  it('keeps the confident "We lean" only when the favourite clears 50%', () => {
    const s = leanExplanation('A', 'B', 0.55, 0.27, 0.18, lean1x2(0.55, 0.27, 0.18))
    expect(s).toContain('We lean A (55%)')
    expect(s).not.toContain('narrow favourites')
  })
})

describe('overCall', () => {
  it('picks Over when likely and lands on a high-scoring game', () => {
    // New Zealand 1-5 Belgium: 6 goals -> Over; if we leaned Over it hits (the user example).
    const c = overCall(0.62, 1, 5)
    expect(c).toEqual({ label: 'Over 2.5', p: 0.62, hit: true })
  })
  it('picks Under when likely and reports its probability', () => {
    // Cape Verde 0-0 Saudi Arabia: 0 goals -> Under hits.
    const c = overCall(0.4, 0, 0)
    expect(c.label).toBe('Under 2.5')
    expect(c.p).toBeCloseTo(0.6)
    expect(c.hit).toBe(true)
  })
  it('marks a miss when the call is wrong', () => {
    expect(overCall(0.7, 0, 0).hit).toBe(false) // leaned Over, only 0 goals
  })
})

describe('bttsCall', () => {
  it('credits a BTTS-yes hit even when the 1X2 call missed', () => {
    // New Zealand 1-5 Belgium: both scored -> BTTS yes hits.
    const c = bttsCall(0.58, 1, 5)
    expect(c).toEqual({ label: 'BTTS yes', p: 0.58, hit: true })
  })
  it('picks No and hits on a clean sheet', () => {
    const c = bttsCall(0.45, 0, 0)
    expect(c.label).toBe('BTTS no')
    expect(c.hit).toBe(true)
  })
})

describe('leanStrength', () => {
  it('marks a majority favourite clear and a plurality favourite slight', () => {
    expect(leanStrength(lean1x2(0.55, 0.27, 0.18))).toBe('clear')
    expect(leanStrength(lean1x2(0.45, 0.3, 0.25))).toBe('slight')
  })

  it('is null when no team is named (tight or draw)', () => {
    expect(leanStrength(lean1x2(0.38, 0.34, 0.28))).toBeNull()
    expect(leanStrength(lean1x2(0.25, 0.45, 0.3))).toBeNull()
  })
})
