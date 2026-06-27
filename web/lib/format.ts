export const pct = (p: number) => `${Math.round(p * 100)}%`

// A draw is almost never the single most-likely 1X2 outcome (P(draw) tops out ~30%), so a plain
// argmax "favourite" is always a team and, with home advantage, is the home side ~2/3 of the time —
// which misreads as a home bias. When the top outcome doesn't clear its nearest rival by this gap,
// there is no honest favourite: we label it "too close to call" instead of naming a team.
export const TIGHT_GAP = 0.06

export type LeanKind = 'team' | 'draw' | 'tight'
export type Lean = { side: 'home' | 'draw' | 'away'; p: number; kind: LeanKind }

// A team lean at or above this is a true favourite (more likely to win than not). Below it the
// named side is only the single most likely outcome — a plurality, not a majority — so "We lean X"
// would overstate it (the side is more likely to NOT win). We frame those as narrow leans instead.
// This is presentation only: it does not change which side is leaned, so the hit-rate scorer
// (eval/scoring.py) is unaffected.
export const MAJORITY = 0.5

export function leanStrength(lean: Lean): 'clear' | 'slight' | null {
  if (lean.kind !== 'team') return null
  return lean.p >= MAJORITY ? 'clear' : 'slight'
}

export function lean1x2(p_home: number, p_draw: number, p_away: number): Lean {
  const arr: { side: 'home' | 'draw' | 'away'; p: number }[] = [
    { side: 'home', p: p_home },
    { side: 'draw', p: p_draw },
    { side: 'away', p: p_away },
  ]
  const [top, second] = [...arr].sort((a, b) => b.p - a.p)
  const kind: LeanKind =
    top.p - second.p < TIGHT_GAP ? 'tight' : top.side === 'draw' ? 'draw' : 'team'
  return { side: top.side, p: top.p, kind }
}

// Display string for a fixture's lean: a tight match shows no team and no percentage (naming a
// 38%-favourite as "the pick" is exactly the misleading framing we're removing).
export function leanText(name: string, p: number, kind: LeanKind): string {
  return kind === 'tight' ? name : `${name} ${pct(p)}`
}

// One plain-language sentence explaining the 1X2 deduction, grounded ONLY in the model's own
// probabilities (no invented facts — the honesty contract). It names the lean and states all three
// outcome probabilities, but deliberately makes NO causal claim about *why* (e.g. "because of home
// advantage"): the model doesn't decompose a lean into strength-vs-venue, so asserting a cause would
// be editorializing beyond the numbers. A tight/draw game explains why we don't name a winner.
export function leanExplanation(
  home: string,
  away: string,
  p_home: number,
  p_draw: number,
  p_away: number,
  lean: Lean,
): string {
  const H = pct(p_home)
  const D = pct(p_draw)
  const A = pct(p_away)
  switch (lean.kind) {
    case 'tight':
      return `Too close to call — ${home} ${H}, draw ${D}, ${away} ${A}. No side is clearly ahead, so we don't lean on a winner.`
    case 'draw':
      return `Evenly matched: a draw (${D}) is the single most likely result, so we don't favour either side.`
    case 'team': {
      const slight = leanStrength(lean) === 'slight'
      if (lean.side === 'home') {
        return slight
          ? `${home} are narrow favourites (${H}, under half) — draw ${D}, ${away} ${A}.`
          : `We lean ${home} (${H}) — draw ${D}, ${away} ${A}.`
      }
      return slight
        ? `${away} are narrow favourites (${A}, under half) — ${home} ${H}, draw ${D}.`
        : `We lean ${away} (${A}) — ${home} ${H}, draw ${D}.`
    }
  }
}

// A resolved call on a binary market: which side we leaned, at what probability, and whether it
// landed. Both markets always have a more-likely side, so we always make a call — the probability
// shows how confident it was (a 51% pick that hits isn't oversold; the number says it was a coin
// flip). Lets the track record credit O/U and BTTS, not just 1X2.
export type MarketCall = { label: string; p: number; hit: boolean }

export function overCall(pOver: number, homeGoals: number, awayGoals: number): MarketCall {
  const actualOver = homeGoals + awayGoals >= 3
  const pickOver = pOver >= 0.5
  return {
    label: pickOver ? 'Over 2.5' : 'Under 2.5',
    p: pickOver ? pOver : 1 - pOver,
    hit: pickOver === actualOver,
  }
}

export function bttsCall(pYes: number, homeGoals: number, awayGoals: number): MarketCall {
  const actualYes = homeGoals > 0 && awayGoals > 0
  const pickYes = pYes >= 0.5
  return {
    label: pickYes ? 'BTTS yes' : 'BTTS no',
    p: pickYes ? pYes : 1 - pYes,
    hit: pickYes === actualYes,
  }
}

// Result from a team's perspective.
export function outcomeChar(teamId: number, homeId: number | null, hg: number, ag: number): 'W' | 'D' | 'L' {
  if (hg === ag) return 'D'
  const homeWon = hg > ag
  return homeWon === (teamId === homeId) ? 'W' : 'L'
}
