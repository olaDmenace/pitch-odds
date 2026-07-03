import { lean1x2, leanExplanation, type LeanKind } from './format'
import type { Match, Prediction, Team } from './types'

export type FixtureVM = {
  id: number
  compId: number
  iso: string
  home: string
  away: string
  homeCrest: string | null
  awayCrest: string | null
  leanName: string
  leanP: number
  leanKind: LeanKind
  leanWhy: string
  pHome: number
  pDraw: number
  pAway: number
  pOver: number
  pBtts: number
  // True only for the genuinely low-confidence regime (neutral-venue tournaments, cold starts).
  // The label carries real meaning on this site — it must never decorate a normal league fixture.
  lowConf?: boolean
}

// A Mix card may be resolved (its match has finished and was scored).
export type MixFixtureVM = FixtureVM & {
  resolved?: { homeGoals: number; awayGoals: number; hit: boolean }
}

const nameOf = (t: Team | undefined, id: number | null) => t?.short_name ?? t?.name ?? `#${id}`

export function toFixtureVM(
  m: Match,
  p: Prediction,
  teams: Map<number, Team>,
  lowConfIds?: Set<number>
): FixtureVM {
  const homeTeam = teams.get(m.home_team_id ?? -1)
  const awayTeam = teams.get(m.away_team_id ?? -1)
  const home = nameOf(homeTeam, m.home_team_id)
  const away = nameOf(awayTeam, m.away_team_id)
  const lean = lean1x2(p.p_home, p.p_draw, p.p_away)
  const leanName =
    lean.kind === 'tight'
      ? 'Too close to call'
      : lean.side === 'home'
        ? home
        : lean.side === 'away'
          ? away
          : 'Draw'
  return {
    id: m.id,
    compId: m.competition_id,
    iso: m.utc_date,
    home,
    away,
    homeCrest: homeTeam?.crest_url ?? null,
    awayCrest: awayTeam?.crest_url ?? null,
    leanName,
    leanP: lean.p,
    leanKind: lean.kind,
    leanWhy: leanExplanation(home, away, p.p_home, p.p_draw, p.p_away, lean),
    pHome: p.p_home,
    pDraw: p.p_draw,
    pAway: p.p_away,
    pOver: p.p_over_25,
    pBtts: p.p_btts_yes,
    lowConf: lowConfIds?.has(m.competition_id) || undefined,
  }
}
