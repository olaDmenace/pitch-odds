// Presentation-only read of a 1X2 triple, mirroring web/lib/format.ts: when the top outcome
// does not clear its nearest rival by TIGHT_GAP there is no honest favourite, so the bar
// carries no signal colour. This never changes which probabilities are shown.
export const TIGHT_GAP = 0.06

export type Side = 'home' | 'draw' | 'away'
export type Lean = { side: Side; p: number; tight: boolean }

export function lean1x2(home: number, draw: number, away: number): Lean {
  const arr: { side: Side; p: number }[] = [
    { side: 'home', p: home },
    { side: 'draw', p: draw },
    { side: 'away', p: away },
  ]
  const [top, second] = [...arr].sort((a, b) => b.p - a.p)
  return { side: top.side, p: top.p, tight: top.p - second.p < TIGHT_GAP }
}

/** The headline call on a fixture, as shown on cards and the match header. */
export type Pick = { side: Side | null; p: number; label: string }

type Teams = {
  home: string | null
  away: string | null
  probabilities: { home: number; draw: number; away: number }
}

/** The pick for a fixture; `side` is null (and no orange is shown) when it is too close. */
export function pickOf(f: Teams): Pick {
  const { home, draw, away } = f.probabilities
  const l = lean1x2(home, draw, away)
  if (l.tight) return { side: null, p: l.p, label: 'Too close to call' }
  const what = l.side === 'home' ? `${f.home ?? 'Home'} win` : l.side === 'away' ? `${f.away ?? 'Away'} win` : 'Draw'
  return { side: l.side, p: l.p, label: `Pick: ${what}` }
}
