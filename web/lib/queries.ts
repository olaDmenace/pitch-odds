import { cache } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase, supabaseCached } from './supabase'
import { bttsCall, overCall, type MarketCall } from './format'
import { toFixtureVM, type MixFixtureVM } from './fixtures'
import { MAX_MIX } from './mix'
import type { Competition, Match, Prediction, Team } from './types'

// PostgREST silently caps any single read at 1000 rows. Every table here grows without bound
// (predictions per run, scores per resolved match, teams per season), so unpaged reads would one
// day start silently dropping data from the public record — the worst possible failure mode for a
// site whose product is an honest track record. All multi-row reads page via these helpers.
const PAGE = 1000

async function pageAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null }>
): Promise<T[]> {
  const out: T[] = []
  for (let start = 0; ; start += PAGE) {
    const { data } = await build(start, start + PAGE - 1)
    const rows = data ?? []
    out.push(...rows)
    if (rows.length < PAGE) return out
  }
}

// Latest prediction per match id, paging newest-first (id is insert-ordered) and stopping as soon
// as every requested match is covered — page one in the common case, but correct even when a
// match's latest prediction is older than 1000 fresher rows for other matches.
// Egress diet (2026-08-07, the day the free-tier quota died): list views never render the
// scoreline heatmap or the reasoning prose, yet select('*') shipped both — kilobytes per row,
// hundreds of rows, every ISR regeneration. The match page fetches its own full row.
const LIST_COLUMNS =
  'id, match_id, model_run_id, created_at, lambda_home, lambda_away, ' +
  'p_home, p_draw, p_away, p_over_25, p_under_25, p_btts_yes, p_btts_no, top_scores'

async function latestPredictions(
  db: SupabaseClient,
  ids: number[]
): Promise<Map<number, Prediction>> {
  const latest = new Map<number, Prediction>()
  if (ids.length === 0) return latest
  for (let start = 0; ; start += PAGE) {
    const { data } = await db
      .from('predictions')
      .select(LIST_COLUMNS)
      .in('match_id', ids)
      .order('id', { ascending: false })
      .range(start, start + PAGE - 1)
    const rows = (data ?? []) as unknown as Prediction[]
    for (const p of rows) {
      if (!latest.has(p.match_id)) {
        latest.set(p.match_id, { ...p, score_matrix: null, reasoning: null })
      }
    }
    if (rows.length < PAGE || latest.size === ids.length) return latest
  }
}

// Reference tables: read through the server-side fetch cache (see supabaseCached), one hour.
const REFERENCE_TTL = 3600

export const getCompetitions = cache(async (): Promise<Map<number, Competition>> => {
  const db = supabaseCached(REFERENCE_TTL)
  const rows = await pageAll<Competition>((from, to) =>
    db
      .from('competitions')
      .select('id, code, name, area, current_season_start_year, emblem_url')
      .order('id')
      .range(from, to)
  )
  return new Map(rows.map((c) => [c.id, c]))
})

export const getTeams = cache(async (): Promise<Map<number, Team>> => {
  const db = supabaseCached(REFERENCE_TTL)
  const rows = await pageAll<Team>((from, to) =>
    db.from('teams').select('id, name, short_name, tla, crest_url').order('id').range(from, to)
  )
  return new Map(rows.map((t) => [t.id, t]))
})

export type FixtureRow = { match: Match; pred: Prediction }

// Upcoming matches that have a prediction, newest prediction per match.
export const getUpcomingFixtures = cache(async (): Promise<FixtureRow[]> => {
  const db = supabase()
  const { data: matches } = await db
    .from('matches')
    .select('*')
    .in('status', ['SCHEDULED', 'TIMED'])
    .order('utc_date', { ascending: true })
    .limit(500)
  const ids = (matches ?? []).map((m) => m.id)
  if (ids.length === 0) return []
  const latest = await latestPredictions(db, ids)
  return (matches ?? [])
    .filter((m) => latest.has(m.id))
    .map((m) => ({ match: m as Match, pred: latest.get(m.id)! }))
})

// Match row alone — for fixtures that never got a prediction (debut-team gap, closed
// 2026-08-22). The page must still render: score, form, H2H, and an honest no-call note.
export const getMatchOnly = cache(async (id: number): Promise<Match | null> => {
  const { data } = await supabase().from('matches').select('*').eq('id', id).maybeSingle()
  return (data as Match) ?? null
})

export type NextFixture = { utc_date: string; competitionName: string | null }

// The very next scheduled match in any covered competition — lets empty slates explain
// themselves ("season break — next fixtures Friday 7 August") instead of looking broken.
export const getNextFixture = cache(async (): Promise<NextFixture | null> => {
  const { data } = await supabase()
    .from('matches')
    .select('utc_date, competition_id')
    .in('status', ['SCHEDULED', 'TIMED'])
    .gte('utc_date', new Date().toISOString())
    .order('utc_date', { ascending: true })
    .limit(1)
  const m = data?.[0]
  if (!m) return null
  const comps = await getCompetitions()
  return { utc_date: m.utc_date, competitionName: comps.get(m.competition_id)?.name ?? null }
})

export type FinishedMatch = {
  home_team_id: number | null
  away_team_id: number | null
  home_goals: number
  away_goals: number
  utc_date: string
  competition_id: number
}

// Last-5 finished matches for a team in a competition, before a date (most recent first).
export const getRecentForm = cache(
  async (competitionId: number, teamId: number, beforeIso: string): Promise<FinishedMatch[]> => {
    const { data } = await supabase()
      .from('matches')
      .select('home_team_id, away_team_id, home_goals, away_goals, utc_date, competition_id')
      .eq('competition_id', competitionId)
      .eq('status', 'FINISHED')
      .lt('utc_date', beforeIso)
      .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
      .order('utc_date', { ascending: false })
      .limit(5)
    return (data ?? []) as FinishedMatch[]
  }
)

// Recent finished meetings between two teams (most recent first).
export const getH2H = cache(
  async (aId: number, bId: number, beforeIso: string): Promise<FinishedMatch[]> => {
    const { data } = await supabase()
      .from('matches')
      .select('home_team_id, away_team_id, home_goals, away_goals, utc_date, competition_id')
      .eq('status', 'FINISHED')
      .lt('utc_date', beforeIso)
      .or(
        `and(home_team_id.eq.${aId},away_team_id.eq.${bId}),and(home_team_id.eq.${bId},away_team_id.eq.${aId})`
      )
      .order('utc_date', { ascending: false })
      .limit(6)
    return (data ?? []) as FinishedMatch[]
  }
)

export type TeamOdds = { teamId: number; name: string; crest: string | null; pWinner: number; pFinal: number; pAdvance: number }
export type BracketSlot = { label: string; team: string | null; crest: string | null; pWinner: number | null }
export type BracketTie = { a: BracketSlot; b: BracketSlot }
export type TournamentView = {
  competition: Competition
  runAt: string
  nSims: number
  teams: TeamOdds[]
  bracket: BracketTie[] | null
}

type SimProbs = Record<string, { p_advance: number; p_final: number; p_winner: number }>
type StoredSlot = { label: string; team_id: number | null }
type StoredBracket = { draw_mode: string; ties: { a: StoredSlot; b: StoredSlot }[] }

// Codes of competitions that currently have a simulation (for nav links).
export const getTournamentCodes = cache(async (): Promise<string[]> => {
  const { data } = await supabase().from('tournament_sim').select('competition_id')
  const ids = [...new Set((data ?? []).map((r) => r.competition_id as number))]
  if (ids.length === 0) return []
  const comps = await getCompetitions()
  return ids.map((id) => comps.get(id)?.code).filter((c): c is string => Boolean(c))
})

// Competition ids that have a tournament simulation (treated as cold-start / low-confidence).
export const getSimCompetitionIds = cache(async (): Promise<Set<number>> => {
  const { data } = await supabase().from('tournament_sim').select('competition_id')
  return new Set((data ?? []).map((r) => r.competition_id as number))
})

// Latest tournament simulation for a competition code, with team names attached.
export const getTournament = cache(async (code: string): Promise<TournamentView | null> => {
  const db = supabase()
  const { data: comp } = await db.from('competitions').select('*').eq('code', code).single()
  if (!comp) return null
  const { data: sims } = await db
    .from('tournament_sim')
    .select('*')
    .eq('competition_id', comp.id)
    .order('run_at', { ascending: false })
    .limit(1)
  if (!sims || sims.length === 0) return null
  const sim = sims[0]
  const teams = await getTeams()
  const probs = sim.probabilities as SimProbs
  const list: TeamOdds[] = Object.entries(probs)
    .map(([tid, p]) => {
      const t = teams.get(Number(tid))
      return {
        teamId: Number(tid),
        name: t?.short_name ?? t?.name ?? `#${tid}`,
        crest: t?.crest_url ?? null,
        pWinner: p.p_winner,
        pFinal: p.p_final,
        pAdvance: p.p_advance,
      }
    })
    .sort((a, b) => b.pWinner - a.pWinner)

  const nameOf = (tid: number | null) =>
    tid != null ? (teams.get(tid)?.short_name ?? teams.get(tid)?.name ?? `#${tid}`) : null
  const crestOf = (tid: number | null) => (tid != null ? (teams.get(tid)?.crest_url ?? null) : null)
  const slot = (s: StoredSlot): BracketSlot => ({
    label: s.label,
    team: nameOf(s.team_id),
    crest: crestOf(s.team_id),
    pWinner: probs[String(s.team_id)]?.p_winner ?? null,
  })
  const stored = sim.bracket as StoredBracket | null
  const bracket: BracketTie[] | null =
    stored && stored.draw_mode === 'template' && Array.isArray(stored.ties)
      ? stored.ties.map(({ a, b }) => ({ a: slot(a), b: slot(b) }))
      : null

  return {
    competition: comp as Competition,
    runAt: sim.run_at,
    nSims: sim.n_sims as number,
    teams: list,
    bracket,
  }
})

export type ReliabilityBin = {
  bin_lo: number
  bin_hi: number
  mean_predicted: number
  observed: number
  count: number
}
export type CalibrationRow = {
  competitionId: number
  competitionName: string
  nTest: number
  modelRps: number
  baseRps: number
  marketRps: number | null // de-vigged bookmaker 1X2 scored on the same holdout (null pre-0012)
  homeRps: number
  brier1x2: number
  brierOver25: number
  brierBtts: number
  baseBrierOver25: number
  baseBrierBtts: number
  logloss1x2: number
  reliability: ReliabilityBin[]
}

// Latest backtest metrics per competition (most-tested first).
export const getCalibration = cache(async (): Promise<CalibrationRow[]> => {
  const db = supabase()
  const rows = await pageAll<Record<string, unknown> & { competition_id: number }>((from, to) =>
    db.from('calibration').select('*').order('run_at', { ascending: false }).range(from, to)
  )
  const comps = await getCompetitions()
  const latest = new Map<number, Record<string, unknown>>()
  for (const r of rows) if (!latest.has(r.competition_id)) latest.set(r.competition_id, r)
  return [...latest.values()]
    .map((r) => ({
      competitionId: r.competition_id as number,
      competitionName: comps.get(r.competition_id as number)?.name ?? 'Competition',
      nTest: (r.n_test as number) ?? 0,
      modelRps: r.model_rps as number,
      baseRps: r.base_rps as number,
      marketRps: (r.market_rps as number | undefined) ?? null,
      homeRps: r.home_rps as number,
      brier1x2: r.model_brier_1x2 as number,
      brierOver25: r.model_brier_over25 as number,
      brierBtts: r.model_brier_btts as number,
      baseBrierOver25: (r.base_brier_over25 as number) ?? NaN,
      baseBrierBtts: (r.base_brier_btts as number) ?? NaN,
      logloss1x2: r.model_logloss_1x2 as number,
      reliability: (r.reliability as ReliabilityBin[]) ?? [],
    }))
    .sort((a, b) => b.nTest - a.nTest)
})

export type BacktestRun = { date: string; modelRps: number; baseRps: number; nTest: number }

// Aggregate (n-weighted) model vs base RPS per backtest run date. Each weekly walk-forward adds a
// point, so this becomes a genuine calibration-over-time record as runs accrue.
export const getCalibrationHistory = cache(async (): Promise<BacktestRun[]> => {
  const db = supabase()
  // Explicit order matters twice: it makes the paging stable, and without it PostgREST's
  // 1000-row cap would drop an *arbitrary* subset of runs from the history.
  const rows = await pageAll<{ run_at: string; n_test: number; model_rps: number; base_rps: number }>(
    (from, to) =>
      db
        .from('calibration')
        .select('run_at, n_test, model_rps, base_rps')
        .order('run_at', { ascending: true })
        .range(from, to)
  )
  const byDate = new Map<string, { mr: number; br: number; n: number }>()
  for (const r of rows) {
    const d = (r.run_at as string).slice(0, 10)
    const n = (r.n_test as number) ?? 0
    const e = byDate.get(d) ?? { mr: 0, br: 0, n: 0 }
    e.mr += (r.model_rps as number) * n
    e.br += (r.base_rps as number) * n
    e.n += n
    byDate.set(d, e)
  }
  return [...byDate.entries()]
    .map(([date, e]) => ({ date, modelRps: e.mr / e.n, baseRps: e.br / e.n, nTest: e.n }))
    .sort((a, b) => a.date.localeCompare(b.date))
})

export type ResolvedRow = {
  matchId: number
  home: string
  away: string
  homeGoals: number
  awayGoals: number
  pHome: number
  pDraw: number
  pAway: number
  outcome: string
  hit: boolean
  over: MarketCall
  btts: MarketCall
}
export type TrackRecord = {
  n: number
  meanRps: number
  hitRate: number
  ouHitRate: number
  bttsHitRate: number
  brierOver25: number
  brierBtts: number
  recent: ResolvedRow[]
}

// Live track record: predictions scored against actual results as fixtures resolve. Reads the
// WHOLE record (paged) — a capped read would quietly drop the oldest resolved predictions from
// the public tally, which is exactly the kind of silent cherry-pick the honesty contract forbids.
type ScoreRow = {
  match_id: number
  p_home: number
  p_draw: number
  p_away: number
  p_over_25: number
  p_btts_yes: number
  home_goals: number
  away_goals: number
  outcome_1x2: string
  hit_1x2: boolean
} & Record<string, unknown>

export const getLiveTrackRecord = cache(async (): Promise<TrackRecord> => {
  const db = supabase()
  const rows = await pageAll<ScoreRow>((from, to) =>
    db.from('prediction_scores').select('*').order('utc_date', { ascending: false }).range(from, to)
  )
  const n = rows.length
  if (n === 0)
    return {
      n: 0,
      meanRps: 0,
      hitRate: 0,
      ouHitRate: 0,
      bttsHitRate: 0,
      brierOver25: 0,
      brierBtts: 0,
      recent: [],
    }
  const mean = (k: string) => rows.reduce((s, r) => s + (r[k] as number), 0) / n
  const meanRps = mean('rps')
  const hitRate = rows.filter((r) => r.hit_1x2).length / n
  const ouHitRate =
    rows.filter((r) => overCall(r.p_over_25, r.home_goals, r.away_goals).hit).length / n
  const bttsHitRate =
    rows.filter((r) => bttsCall(r.p_btts_yes, r.home_goals, r.away_goals).hit).length / n
  const brierOver25 = mean('brier_over25')
  const brierBtts = mean('brier_btts')

  const teams = await getTeams()
  const recentRows = rows.slice(0, 12)
  const { data: matches } = await db
    .from('matches')
    .select('id, home_team_id, away_team_id')
    .in('id', recentRows.map((r) => r.match_id))
  const mById = new Map((matches ?? []).map((m) => [m.id, m]))
  const nm = (id: number | null | undefined) =>
    (id != null && (teams.get(id)?.short_name ?? teams.get(id)?.name)) || `#${id}`
  const recent: ResolvedRow[] = recentRows.map((r) => {
    const m = mById.get(r.match_id)
    return {
      matchId: r.match_id,
      home: nm(m?.home_team_id),
      away: nm(m?.away_team_id),
      homeGoals: r.home_goals,
      awayGoals: r.away_goals,
      pHome: r.p_home,
      pDraw: r.p_draw,
      pAway: r.p_away,
      outcome: r.outcome_1x2,
      hit: r.hit_1x2,
      over: overCall(r.p_over_25, r.home_goals, r.away_goals),
      btts: bttsCall(r.p_btts_yes, r.home_goals, r.away_goals),
    }
  })
  return { n, meanRps, hitRate, ouHitRate, bttsHitRate, brierOver25, brierBtts, recent }
})

// Fixtures for an explicit id list, in the requested order. Resolved (finished + scored) matches
// use their leak-free pre-match probabilities from prediction_scores and carry a result; pending
// matches use their latest live prediction. Ids with neither are dropped.
export const getFixturesByIds = cache(async (ids: number[]): Promise<MixFixtureVM[]> => {
  const wanted = ids.slice(0, MAX_MIX)
  if (wanted.length === 0) return []
  const db = supabase()
  const [teams, simIds] = await Promise.all([getTeams(), getSimCompetitionIds()])

  const [{ data: matches }, { data: scores }, latestPred] = await Promise.all([
    db.from('matches').select('*').in('id', wanted),
    db.from('prediction_scores').select('*').in('match_id', wanted),
    latestPredictions(db, wanted),
  ])

  const scoreById = new Map((scores ?? []).map((s) => [s.match_id, s]))
  const matchById = new Map((matches ?? []).map((m) => [m.id, m as Match]))

  const out: MixFixtureVM[] = []
  for (const id of wanted) {
    const m = matchById.get(id)
    if (!m) continue
    const s = scoreById.get(id)
    if (s) {
      const pred = {
        match_id: id,
        p_home: s.p_home,
        p_draw: s.p_draw,
        p_away: s.p_away,
        p_over_25: s.p_over_25,
        p_btts_yes: s.p_btts_yes,
      } as unknown as Prediction
      out.push({
        ...toFixtureVM(m, pred, teams, simIds),
        resolved: { homeGoals: s.home_goals, awayGoals: s.away_goals, hit: s.hit_1x2 },
      })
      continue
    }
    const p = latestPred.get(id)
    if (p) out.push(toFixtureVM(m, p, teams, simIds))
  }
  return out
})

export type TeamScore = {
  match_id: number
  p_home: number
  p_draw: number
  p_away: number
  home_goals: number
  away_goals: number
  hit_1x2: boolean
  outcome_1x2: string
}
export type TeamFixturesData = {
  upcoming: { match: Match; pred: Prediction }[]
  results: { match: Match; score: TeamScore }[]
  /** Last five finished matches (any competition, predicted or not) — the form strip. */
  form: Match[]
}

// A team's upcoming fixtures (with their latest prediction) and recently resolved matches (with the
// leak-free pre-match score). Powers /team/[id].
export const getTeamFixtures = cache(async (teamId: number): Promise<TeamFixturesData> => {
  const db = supabase()
  const { data: matches } = await db
    .from('matches')
    .select('*')
    .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
    .order('utc_date', { ascending: true })
    .limit(800)
  const ms = (matches ?? []) as Match[]
  const upcomingMatches = ms.filter((m) => m.status === 'SCHEDULED' || m.status === 'TIMED')
  const finishedMatches = ms
    .filter((m) => m.status === 'FINISHED' && m.home_goals !== null)
    .slice(-12)
    .reverse()
  const upIds = upcomingMatches.map((m) => m.id)
  const finIds = finishedMatches.map((m) => m.id)

  const [latestPred, scoresRes] = await Promise.all([
    latestPredictions(db, upIds),
    finIds.length
      ? db.from('prediction_scores').select('*').in('match_id', finIds)
      : Promise.resolve({ data: [] as TeamScore[] }),
  ])
  const scoreByMatch = new Map((scoresRes.data ?? []).map((s) => [s.match_id, s as TeamScore]))

  return {
    upcoming: upcomingMatches
      .filter((m) => latestPred.has(m.id))
      .slice(0, 20)
      .map((m) => ({ match: m, pred: latestPred.get(m.id)! })),
    results: finishedMatches
      .filter((m) => scoreByMatch.has(m.id))
      .map((m) => ({ match: m, score: scoreByMatch.get(m.id)! })),
    form: finishedMatches.slice(0, 5),
  }
})

// Timestamp of the most recent prediction write — i.e. the last successful pipeline run. Powers
// the "Updated …" freshness stamp so a silently-broken pipeline shows as stale instead of passing
// old numbers off as current.
export const getLastUpdated = cache(async (): Promise<string | null> => {
  const { data } = await supabase()
    .from('predictions')
    .select('created_at')
    // Newest row by primary key (ids are insert-ordered). Sorting by created_at has no index
    // to use and hits the statement timeout on this table, which silently blanked the stamp.
    .order('id', { ascending: false })
    .limit(1)
  return data?.[0]?.created_at ?? null
})

export type BookOdds = {
  bookmaker: string
  capturedAt: string
  x1x2?: { home: number; draw: number; away: number }
  ou25?: { over: number; under: number }
}

// Latest pre-kickoff odds snapshot per bookmaker for one match (live capture writes snapshots
// append-only). Display context only — shown next to OUR probabilities, never as advice.
export const getLatestOdds = cache(async (matchId: number): Promise<BookOdds[]> => {
  const { data } = await supabase()
    .from('odds')
    .select('bookmaker, market, captured_at, home, draw, away, over, under')
    .eq('match_id', matchId)
    .order('captured_at', { ascending: false })
    .limit(40)
  const byBook = new Map<string, BookOdds>()
  for (const r of data ?? []) {
    const b: BookOdds = byBook.get(r.bookmaker) ?? {
      bookmaker: r.bookmaker,
      capturedAt: r.captured_at,
    }
    if (r.market === '1x2' && !b.x1x2 && r.home && r.draw && r.away) {
      b.x1x2 = { home: r.home, draw: r.draw, away: r.away }
    }
    if (r.market === 'ou25' && !b.ou25 && r.over && r.under) {
      b.ou25 = { over: r.over, under: r.under }
    }
    byBook.set(r.bookmaker, b)
  }
  return [...byBook.values()].filter((b) => b.x1x2 || b.ou25)
})

export const getMatchWithPrediction = cache(
  async (id: number): Promise<FixtureRow | null> => {
    const db = supabase()
    const { data: match } = await db.from('matches').select('*').eq('id', id).single()
    if (!match) return null
    const { data: preds } = await db
      .from('predictions')
      .select('*')
      .eq('match_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
    if (!preds || preds.length === 0) return null
    return { match: match as Match, pred: preds[0] as Prediction }
  }
)

export type ScorerRow = {
  competition_id: number
  season_year: number
  player_name: string
  team_id: number | null
  goals: number
  assists: number | null
  penalties: number | null
  matches_played: number | null
}

// Top scorers, latest available season per competition (off-season leagues carry the
// season just finished until the new one starts scoring).
export const getTopScorers = cache(async (): Promise<Map<number, ScorerRow[]>> => {
  const db = supabase()
  const rows = await pageAll<ScorerRow>((from, to) =>
    db
      .from('top_scorers')
      .select('competition_id, season_year, player_name, team_id, goals, assists, penalties, matches_played')
      .order('goals', { ascending: false })
      .range(from, to)
  )
  const latestSeason = new Map<number, number>()
  for (const r of rows) {
    const cur = latestSeason.get(r.competition_id)
    if (cur === undefined || r.season_year > cur) latestSeason.set(r.competition_id, r.season_year)
  }
  const byComp = new Map<number, ScorerRow[]>()
  for (const r of rows) {
    if (r.season_year !== latestSeason.get(r.competition_id)) continue
    const list = byComp.get(r.competition_id) ?? []
    list.push(r)
    byComp.set(r.competition_id, list)
  }
  for (const list of byComp.values()) {
    list.sort((a, b) => b.goals - a.goals || (b.assists ?? 0) - (a.assists ?? 0))
  }
  return byComp
})
