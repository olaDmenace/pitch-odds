export type Competition = {
  id: number
  code: string
  name: string
  area: string | null
  current_season_start_year: number | null
  emblem_url: string | null
}

export type Team = {
  id: number
  name: string
  short_name: string | null
  tla: string | null
  crest_url: string | null
}

export type Match = {
  id: number
  competition_id: number
  season_year: number
  utc_date: string
  status: string
  matchday: number | null
  home_team_id: number | null
  away_team_id: number | null
  home_goals: number | null
  away_goals: number | null
  winner: string | null
}

export type TopScore = { home: number; away: number; prob: number }

export type Prediction = {
  id: number
  match_id: number
  model_run_id: number
  created_at: string
  lambda_home: number
  lambda_away: number
  p_home: number
  p_draw: number
  p_away: number
  p_over_25: number
  p_under_25: number
  p_btts_yes: number
  p_btts_no: number
  score_matrix: number[][] | null
  top_scores: TopScore[] | null
  reasoning: string | null
}
