# Understat xG Source Adapter — Design (swap-in for the blocked FBref source)

**Date:** 2026-06-25
**Status:** Design for review. A focused **revision** of the xG features design
(`2026-06-24-xg-features-design.md`) — it replaces the data **source layer only**. The model, join,
crosswalk mechanism, schema, experiment, and decision rule are unchanged.
**Owner:** model/ (ingest)

---

## 1. Why this revision

The xG design chose **FBref** for breadth (all 12 competitions). Implementation proved FBref
**cannot be automated**: it returns HTTP 403 to httpx, to `WebFetch`, and to headless Chromium, and
its Cloudflare protection blocks GitHub Actions IP ranges even harder. The only way to get FBref
pages is a human in a real browser — which breaks the load-bearing architectural principle: this
system is **batch and unattended** (scheduled CI jobs write Supabase; the web only reads). A manual
"save 30 HTML pages weekly" step is not a pipeline.

So the earlier tradeoff inverts: **an automatable source beats a broader un-automatable one.**
Understat returns xG as JSON over plain HTTP, runs fine from CI, and covers the **top-5 European
leagues** — the bulk of interest. The other 7 competitions stay goal-only via the model's existing
graceful fallback (effective `w=0`). This keeps the whole pipeline automated, scheduled, and honest.

## 2. What stays exactly the same (no rework)

These were built source-agnostic and do **not** change:

- **`model/xg_blend.py`** — the goals↔xG blend fitter (`w=0` ≡ Dixon–Coles). Unchanged.
- **`eval/xg_decision.py`** — the §6 per-competition decision rule. Unchanged.
- **`scripts/experiment_xg.py`** — the w-sweep gate (reads `match_xg` via `backtest_competition(with_xg=)`). Unchanged.
- **`ingest/xg_join.py`** — joins (date, home, away, xg, xg) rows to our matches by team-pair + date.
  Already source-neutral; it just needs rows of the shared shape (§4).
- **`ingest/crosswalk.py`** — `normalise` / `propose_crosswalk` / `load_crosswalk` take generic
  names; reused as-is (only the CSV's source column is renamed, §5).
- **Schema** — `match_xg` (migration `0009`, already applied). The `source` column will hold
  `'understat'`.

The FBref modules (`ingest/fbref.py`, `fbref_paths.py`, `scripts/fbref_urls.py`,
`scripts/build_xg_crosswalk.py` and their tests) are **retained but inert** — kept as a documented,
tested alternative for a future paid/headed-fetch path; they are not wired into the live pipeline.

## 3. Coverage

| our id | competition | Understat league | season label |
|---|---|---|---|
| 2021 | Premier League | `EPL` | start year (`2024` = 2024-25) |
| 2014 | La Liga | `La_liga` | start year |
| 2002 | Bundesliga | `Bundesliga` | start year |
| 2019 | Serie A (Italy) | `Serie_A` | start year |
| 2015 | Ligue 1 | `Ligue_1` | start year |

The remaining 7 competitions (CL, Eredivisie, Primeira, Championship, Brazil, WC, EC) have no
Understat coverage → no `match_xg` rows → the blend falls back to goals automatically. Understat's
season is always a single start year, so the FBref single-year/cross-year split is moot here.

## 4. The adapter

**`model/src/pitchodds/ingest/understat.py`** — two units:

1. **Pure `parse_dates_data(html) -> list[XgRow]`.** Understat embeds matches in a script as
   `var datesData = JSON.parse('<escaped-json>')`. Extract the string between `JSON.parse('` and
   `')`, decode the `\xHH` escapes (`raw.encode("utf-8").decode("unicode_escape")` — Understat
   escapes quotes and accented names this way), `json.loads`, then for each match keep only
   `isResult == True` and emit one row per played match:
   - `date` = `match["datetime"][:10]`
   - `home_team` = `match["h"]["title"]`, `away_team` = `match["a"]["title"]`
   - `xg_home` = `float(match["xG"]["h"])`, `xg_away` = `float(match["xG"]["a"])`
   Fixture-tested against a checked-in `tests/fixtures/understat_league.html`, including one
   accented team name (e.g. "Atlético Madrid") to prove the escape-decode is correct.

2. **`UnderstatClient`** — a throttled httpx client (reuse the token-bucket / backoff discipline from
   `ingest/client.py`; ~3s spacing is plenty — Understat isn't rate-aggressive) with the same
   on-disk cache pattern as the FBref client (cache-first `get_html`). One method
   `league_season(league, year) -> list[XgRow]` fetching
   `https://understat.com/league/{league}/{year}`.

**Shared row type.** Introduce `XgRow` (frozen dataclass: `date, home_team, away_team, xg_home,
xg_away`) in `ingest/xg_join.py` (or a tiny `ingest/xg_types.py`) and have both `xg_join.join_xg`
and the Understat parser use it. Update `join_xg`'s signature/type from the FBref-specific
`MatchLogRow` to `XgRow` (FBref's `parse_match_log` can return `XgRow` too — one-line change — so
nothing FBref breaks).

**`model/src/pitchodds/ingest/understat_leagues.py`** — the §3 mapping:
```python
UNDERSTAT_LEAGUES: dict[int, str] = {
    2021: "EPL", 2014: "La_liga", 2002: "Bundesliga", 2019: "Serie_A", 2015: "Ligue_1",
}
```

## 5. Crosswalk (Understat team title ↔ our team id)

Same mechanism, generic columns. The verified, checked-in CSV becomes
**`model/data/xg_team_xref.csv`** with header `football_data_id,source_name,competition_id`
(`source_name` = the Understat `title`). `load_crosswalk` keys on `(competition_id, source_name)` —
a one-word rename from `fbref_name`. Understat titles are stable per league (~20 names each), so the
crosswalk is small and changes only with promotion/relegation. Builder: `scripts/build_xg_crosswalk.py`
gains an Understat path (or a new `scripts/build_understat_crosswalk.py`) that scrapes one current
season, collects distinct titles, fuzzy-proposes via `propose_crosswalk`, and writes the CSV for
one-time human verification (the correctness gate stays).

## 6. Ingest job (the automation payoff)

**`scripts/run_ingest_xg.py`** points at Understat: for each of the 5 leagues × N seasons, fetch the
league-season page, map titles via the crosswalk, `join_xg` to our FINISHED matches (team-pair +
date ±1d), upsert `match_xg` (`source='understat'`), and log unmatched rows. Idempotent on
`match_id`. Because Understat is plain-HTTP, this runs **unattended in GitHub Actions**:

- **Backfill:** `--seasons 3` once (15 page fetches).
- **Weekly refresh:** `--seasons 1` for the 5 leagues = **5 requests**, added as a CI step before
  the weekly backtest. No human, no local cache, no manual save — the architectural requirement met.

**Source-consistency rule:** a competition's `match_xg` must come from a single source. We use
Understat only; we do **not** mix FBref-backfilled and Understat values for the same competition (xG
models differ, which would corrupt the time series).

## 7. Validation (unchanged gate)

Run `scripts/experiment_xg.py` after backfill: per-competition w-sweep `{0,.25,.5,.75,1}` through the
leak-free walk-forward; adopt `w>0` only if it clears the §6 rule (RPS improve ≥0.001 AND O/U+BTTS
Brier not worse by >+0.0005). Only the 5 covered competitions can adopt `w>0`; the rest stay `w=0`.
Record the per-competition verdict in the xG design's §10 and write `model/data/xg_weights.json`.

## 8. Risks & caveats

- **Understat escape decoding** — accented names rely on the `unicode_escape` step; the fixture test
  with an accented team guards it, and `crosswalk.normalise` strips accents anyway.
- **Understat availability/politeness** — lighter than FBref but still third-party; throttle + cache
  + backoff, and the weekly job is only 5 requests. If Understat ever blocks CI, the model degrades
  gracefully to goal-only (no outage, just no xG that week).
- **Coverage** — 5 of 12 competitions. Honest and stated; the other 7 are goal-only by design.
- **xG-source consistency** — enforced by §6's single-source rule.

## 9. Out of scope

- The 7 non-Understat competitions (would need a paid API or the shelved FBref/headed path).
- Surfacing xG in the UI or reasoning layer (separate spec).
- Removing the inert FBref modules (optional later cleanup).

## 10. Phases (TDD, each independently testable)

1. `XgRow` shared type + retarget `join_xg`/`parse_match_log` to it (refactor; existing tests stay green).
2. `understat.py` parser + `UnderstatClient` + `understat_leagues.py`; fixture test incl. accented name.
3. Crosswalk for Understat (`xg_team_xref.csv` schema + builder path); `load_crosswalk` rename.
4. Retarget `run_ingest_xg.py` to Understat; backfill 3 seasons (runs here — plain HTTP).
5. Run `experiment_xg.py`; record §10 verdict + `xg_weights.json`; if any of the 5 clears, wire
   `run_predict` (the deferred Task 9) and add the weekly Understat refresh to CI.
