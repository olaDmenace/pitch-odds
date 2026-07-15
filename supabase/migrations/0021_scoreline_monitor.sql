-- Private exact-scoreline accuracy monitor (admin-only surface for now).
-- Did the model's #1 scoreline / any of its top 3 match the final score, and what probability
-- it assigned to its #1 (its own expected hit rate). Decides whether "score prediction" is
-- worth productising — measured before marketed, per the honesty contract.
alter table public.prediction_scores
  add column if not exists top_score_hit boolean,
  add column if not exists top3_score_hit boolean,
  add column if not exists p_top_score double precision;
