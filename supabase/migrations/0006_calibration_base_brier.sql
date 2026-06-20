-- Store the base-rate Brier for the Over/Under 2.5 and BTTS markets alongside the model's,
-- so the backtest gate (which now requires beating the base rate on those markets too) is
-- visible on the Calibration page — the model figure can be shown as a "beats base" win.

alter table calibration add column if not exists base_brier_over25 double precision;
alter table calibration add column if not exists base_brier_btts   double precision;
