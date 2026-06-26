# O/U-2.5 & BTTS recalibration — negative result (2026-06-26)

**Decision: DO NOT SHIP isotonic recalibration for the Over/Under-2.5 and BTTS markets.** It does
not improve held-out accuracy; it slightly hurts on average.

## Why we looked

The calibration page shows these two markets only beat the base rate in ~3/10 competitions. A
natural fix is recalibration: fit a monotonic map (isotonic) from predicted probability to observed
frequency on the leak-free out-of-fold pairs the backtest already produces, and apply it live.

## What the data says

5-fold cross-validated Brier on the backtest's out-of-fold pairs, per competition × market —
`delta = rawBrier − calBrier` (positive = recalibration helps):

- Helps in 7 of 16 cases; **hurts in 9 of 16**, and the harm is usually larger (worst −0.0127 vs
  best gain +0.0050).
- The Brier **reliability** term is tiny everywhere (~0.002–0.017): the model is already
  well-calibrated on these markets. Reliability ≈ resolution, both small.

## Why

Near-base-rate Brier here is a **resolution** problem, not a calibration problem. The model is
calibrated but can't *discriminate* over- from under-2.5 (or BTTS yes/no) much beyond the league
average. Recalibration only removes miscalibration (reliability), of which there is almost none, so
fitting an isotonic curve on finite data adds more variance than it removes.

## Outcome

No recalibration layer. The honest lever for these markets is **resolution** — better signal
(shot-level/xG-for-totals features, situational data), which is a model-capacity question, not a
post-hoc transform. Revisit only with new features, behind the same cross-validated gate.
