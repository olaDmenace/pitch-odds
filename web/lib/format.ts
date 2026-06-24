export const pct = (p: number) => `${Math.round(p * 100)}%`

// A draw is almost never the single most-likely 1X2 outcome (P(draw) tops out ~30%), so a plain
// argmax "favourite" is always a team and, with home advantage, is the home side ~2/3 of the time —
// which misreads as a home bias. When the top outcome doesn't clear its nearest rival by this gap,
// there is no honest favourite: we label it "too close to call" instead of naming a team.
export const TIGHT_GAP = 0.06

export type LeanKind = 'team' | 'draw' | 'tight'
export type Lean = { side: 'home' | 'draw' | 'away'; p: number; kind: LeanKind }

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
// probabilities (no invented facts — the honesty contract). It also makes our home-advantage
// "bias" explicit: a home lean credits home advantage, an away lean notes it was overcome, and a
// tight/draw game explains why we don't name a winner (a draw rarely tops the three-way pick even
// though draws are common).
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
    case 'team':
      return lean.side === 'home'
        ? `We lean ${home} (${H}), helped by home advantage — draw ${D}, ${away} ${A}.`
        : `We lean ${away} (${A}) even away from home, where their edge outweighs ${home}'s home advantage — draw ${D}.`
  }
}

// Result from a team's perspective.
export function outcomeChar(teamId: number, homeId: number | null, hg: number, ag: number): 'W' | 'D' | 'L' {
  if (hg === ag) return 'D'
  const homeWon = hg > ag
  return homeWon === (teamId === homeId) ? 'W' : 'L'
}
