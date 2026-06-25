# xG features — verdict & rollout (2026-06-25)

The pre-registered xG-blend experiment (design: `2026-06-24-xg-features-design.md`; adapter:
`2026-06-25-understat-xg-source-adapter.md`) is **complete and shipped**. This records what was
found and what went live.

## Root cause: the "Understat is Cloudflare-blocked" diagnosis was wrong

Earlier work concluded Understat was unreachable from automation (a stripped ~18 KB page with no
match data) and assumed Cloudflare IP-gating. Direct testing on 2026-06-25 disproved this:

- Understat's server is plain **`Apache/2.4.29 (Ubuntu)`** — no Cloudflare in front.
- The site **moved its match data out of the page HTML** (the old `var datesData = JSON.parse(...)`
  blob no longer exists) into a JSON endpoint: **`GET /getLeagueData/{league}/{year}`**, which the
  page's own JS fetches. It returns `{teams, players, dates}`.
- The endpoint 404s unless the request carries **`X-Requested-With: XMLHttpRequest`** (the header
  the front-end sends). With it, any User-Agent works — plain HTTP, fully CI-automatable. No proxy,
  residential IP, or browser needed.

The adapter (`ingest/understat.py`) was rewritten around this endpoint (`parse_league_data` +
`UnderstatClient.get_text`), tested against a JSON fixture and the live API.

## Crosswalk

`scripts/build_understat_crosswalk.py` had a correctness bug: it fuzzy-matched Understat titles
against **all** teams in the DB, producing cross-league mismaps (Serie A "Inter" → a Brazilian
club, "Lyon" → "Slovenia", "FC Cologne" → "Barcelona"). Fixed to restrict candidates to each
competition's actual roster (team ids appearing in that competition's matches). The 5 residual
within-league collisions (Real Sociedad, Inter, Lyon, Lens, Rennes) were hand-verified against the
DB. Result: `model/data/xg_team_xref.csv`, 96 teams across EPL, La Liga, Bundesliga, Serie A,
Ligue 1; no duplicate ids within a competition.

## Coverage (`match_xg`, 3-season backfill)

3,369 rows. Share of FINISHED matches with xG: EPL 85%, Bundesliga 85%, Serie A 85%, Ligue 1 84%,
La Liga 67% (the gap is relegated teams from older seasons that aren't in the current crosswalk).

## §6 verdict — blend adopted in all 5 leagues with xG

Leak-free walk-forward, w ∈ {0, .25, .5, .75, 1}. Rule: adopt the best w>0 only if 1X2 RPS
improves over the w=0 control by ≥0.001 **and** O/U-2.5 and BTTS Brier each worsen by ≤0.0005.

| Comp | League | chosen w | RPS w=0 → chosen | Δ RPS |
|------|--------|---------:|------------------|------:|
| 2015 | Ligue 1 | 1.0 | 0.2132 → 0.2059 | −0.0073 |
| 2002 | Bundesliga | 1.0 | 0.1987 → 0.1950 | −0.0037 |
| 2021 | EPL | 0.75 | 0.2124 → 0.2098 | −0.0026 |
| 2014 | La Liga | 1.0 | 0.2023 → 0.2001 | −0.0022 |
| 2019 | Serie A | 0.5 | 0.2021 → 0.2008 | −0.0013 |

The other 5 evaluated competitions have no xG → identical across weights → stay at w=0 (correct).
Weights written to `model/data/xg_weights.json`.

## What went live

- `run_predict.py` loads `xg_weights.json` and fits adopted competitions with `XgBlendModel`
  (xG attached to training matches via `fetch_match_xg`); all others keep plain Dixon–Coles. The
  `model_runs.params` records `blend_w` for traceability.
- `.github/workflows/pipeline.yml` gained a daily **"Refresh xG (Understat current season →
  match_xg)"** step (`run_ingest_xg.py --seasons 1`, best-effort) before scoring/predicting.
- Predictions regenerated for the adopted leagues with upcoming fixtures (EPL, Serie A, Ligue 1);
  Bundesliga and La Liga adopt automatically once next-season fixtures are scheduled.
