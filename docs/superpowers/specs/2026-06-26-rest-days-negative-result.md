# Rest-days / congestion feature — negative result (2026-06-26)

**Decision: DO NOT SHIP a rest-days model feature.** The signal isn't there in our data, and
what looks like a signal points the wrong way because it's confounded by team quality.

## Why we looked

Brainstorming richer free features (alongside the national-team Elo prior), schedule congestion
(days since a team's last match) was a candidate: tired teams should score less. We agreed to add
it only if it actually helps (no-regression gate), so we measured before building.

## What the data says

Across 5 league seasons of finished matches (football-data), computing each team's days of rest
before each match:

**Rest *advantage* vs result** (home rest − away rest):

| Rest situation | n | home result rate | avg goal diff |
|---|---:|---:|---:|
| home +2d more rest | 358 | 0.553 | +0.218 |
| similar | 3095 | 0.558 | +0.266 |
| away +2d more rest | 387 | 0.588 | +0.328 |

When the **away** team is *more* rested, the **home** team does *better* — the opposite of fatigue.

**Own scoring vs own rest** (home and away pooled):

| Own rest | n | goals/match |
|---|---:|---:|
| short (≤3d) | 668 | 1.466 |
| mid (4–5d) | 1222 | 1.300 |
| rested (≥6d) | 5908 | 1.432 |

Short-rest teams score the *most*, not the least. Non-monotonic, against fatigue.

## Why

Rest is **confounded by team quality and fixture context**. Teams play on short rest mainly because
they're strong (in Europe / cups, with midweek games); weaker teams that exit those competitions get
long rests. So "more rest" proxies for "weaker / less in-form opponent quality," and "short rest"
proxies for "strong attacking side." After the model already fits attack/defence strength, the
residual rest effect is tiny and noisy, and the raw effect would inject the confound.

To make rest useful we'd need data we don't have (European/cup involvement per team-week, travel
distance, squad rotation). With football-data alone, it's not a clean free signal.

## Outcome

No change to the model. The calibrated league models are untouched (zero regression risk). If we
later add the confound controls (competition involvement, travel), revisit with the same
no-regression gate.
