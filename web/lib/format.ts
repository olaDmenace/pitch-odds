export const pct = (p: number) => `${Math.round(p * 100)}%`

export type Lean = { side: 'home' | 'draw' | 'away'; p: number }

export function lean1x2(p_home: number, p_draw: number, p_away: number): Lean {
  const arr: Lean[] = [
    { side: 'home', p: p_home },
    { side: 'draw', p: p_draw },
    { side: 'away', p: p_away },
  ]
  return arr.reduce((a, b) => (b.p > a.p ? b : a))
}
