// What a slip leg says in words. Every market the slip builder can pick (model/src/pitchodds/
// slips.py) needs its own branch here: a market that falls through to another market's wording
// shows a correctly settled leg under the wrong name.

export type SlipLeg = {
  match_id: number
  market: '1x2' | 'ou25' | 'btts'
  pick: 'home' | 'draw' | 'away' | 'over' | 'under' | 'yes' | 'no'
  model_p: number
  book_odds: number
  // 'void': the match was not played, so the leg dropped out and the slip settled on the rest.
  result: 'pending' | 'won' | 'lost' | 'void'
}

export type MatchLabel = { home: string; away: string }

export function legLabel(leg: SlipLeg, label: MatchLabel | undefined): string {
  const home = label?.home ?? 'Home'
  const away = label?.away ?? 'Away'
  if (leg.market === '1x2') {
    return leg.pick === 'home' ? `${home} to win` : leg.pick === 'away' ? `${away} to win` : 'Draw'
  }
  if (leg.market === 'btts') {
    return leg.pick === 'yes' ? 'Both teams to score' : 'Both teams to score: no'
  }
  if (leg.market === 'ou25') {
    return leg.pick === 'over' ? 'Over 2.5 goals' : 'Under 2.5 goals'
  }
  // A market this build does not know: say so plainly instead of borrowing another's name.
  return `${String(leg.market)}: ${String(leg.pick)}`
}
