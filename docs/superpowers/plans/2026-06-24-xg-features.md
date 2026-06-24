# xG Features Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ingest FBref/StatsBomb xG into a `match_xg` table and add a goals↔xG blend Dixon–Coles fitter (`w=0` = today's model), then adopt a per-competition blend weight only where it beats the control on the leak-free walk-forward gate.

**Architecture:** A throttled FBref scraper + a verified team-ID crosswalk populate `match_xg` (idempotent on our `match_id`). xG is attached to `MatchResult` and consumed by a new `XgBlendModel` that satisfies the existing `ScorelineFitter` protocol, so the existing `walk_forward` gate runs it unchanged. A `w`-sweep experiment applies a pre-registered decision rule per competition.

**Tech Stack:** Python 3.11, httpx (reusing the throttle pattern from `ingest/client.py`), numpy/scipy, supabase-py, ruff/black/pytest. Run all commands from `model/`.

**Spec:** `docs/superpowers/specs/2026-06-24-xg-features-design.md`

---

## File Structure

- `supabase/migrations/0009_match_xg.sql` — new `match_xg` table (PK = `match_id`), RLS anon-read.
- `model/src/pitchodds/ingest/fbref.py` — throttled `FbrefClient` (on-disk cache) + pure `parse_match_log(html)`.
- `model/src/pitchodds/ingest/crosswalk.py` — `propose_crosswalk(...)` (fuzzy) + `load_crosswalk(path)`.
- `model/src/pitchodds/ingest/xg_join.py` — pure `join_xg(fbref_rows, our_matches, xref)` → matched/unmatched.
- `model/src/pitchodds/model/xg_blend.py` — `XgBlendModel` (`ScorelineFitter`); `w=0` delegates to Dixon–Coles.
- `model/src/pitchodds/model/dixon_coles.py` — extend `MatchResult` with optional `xg_home`/`xg_away`.
- `model/src/pitchodds/eval/runner.py` — fetch + attach xG to `MatchResult` (`backtest_competition(..., with_xg=)`).
- `model/scripts/build_xg_crosswalk.py` — auto-propose crosswalk → `model/data/fbref_team_xref.csv`.
- `model/scripts/run_ingest_xg.py` — scrape → map → join → upsert `match_xg` + log unmatched.
- `model/scripts/experiment_xg.py` — per-competition `w`-sweep + §6 decision rule.
- `model/scripts/run_predict.py` — (Phase 5, conditional) load `xg_weights.json`, use the blend fitter.
- `model/data/fbref_team_xref.csv`, `model/data/xg_weights.json` — checked-in config.
- Tests: `model/tests/test_fbref.py`, `test_crosswalk.py`, `test_xg_join.py`, `test_xg_blend.py`, `test_experiment_xg.py`, plus `model/tests/fixtures/fbref_match_log.html`.

---

## Phase 1 — Schema + FBref scraper/parser

### Task 1: `match_xg` migration

**Files:**
- Create: `supabase/migrations/0009_match_xg.sql`

- [ ] **Step 1: Write the migration**

```sql
-- xG per match from FBref/StatsBomb, keyed on our match_id (idempotent upsert).
-- Separate table keeps the football-data.org mirror clean; anon may read.
create table if not exists match_xg (
  match_id   integer primary key references matches(id),
  xg_home    double precision not null,
  xg_away    double precision not null,
  source     text not null default 'fbref',
  fetched_at timestamptz not null default now()
);

alter table match_xg enable row level security;
create policy "anon read match_xg" on match_xg for select to anon using (true);
```

- [ ] **Step 2: Apply locally / to the linked project**

Run: `supabase db push`
Expected: `0009_match_xg.sql` applied; `match_xg` listed in the schema. (If the Supabase CLI is unavailable, apply the same SQL via the MCP `apply_migration` tool.)

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/0009_match_xg.sql
git commit -m "feat(db): match_xg table for FBref expected-goals"
```

### Task 2: FBref match-log parser (pure, fixture-tested)

The parser is dependency-free: FBref table cells carry `data-stat` attributes (`date`, `home_team`, `home_xg`, `away_xg`, `away_team`). We extract rows via the stdlib `html.parser`.

**Files:**
- Create: `model/src/pitchodds/ingest/fbref.py`
- Create: `model/tests/fixtures/fbref_match_log.html`
- Create: `model/tests/test_fbref.py`

- [ ] **Step 1: Write the HTML fixture**

Create `model/tests/fixtures/fbref_match_log.html` (a minimal, well-formed match-log table — two complete rows and one xG-less future fixture that must be skipped):

```html
<table id="sched"><tbody>
<tr>
  <td data-stat="date">2024-08-17</td>
  <td data-stat="home_team">Manchester City</td>
  <td data-stat="home_xg">2.3</td>
  <td data-stat="score">2&ndash;0</td>
  <td data-stat="away_xg">0.7</td>
  <td data-stat="away_team">Chelsea</td>
</tr>
<tr>
  <td data-stat="date">2024-08-18</td>
  <td data-stat="home_team">Arsenal</td>
  <td data-stat="home_xg">1.1</td>
  <td data-stat="score">1&ndash;1</td>
  <td data-stat="away_xg">1.4</td>
  <td data-stat="away_team">Wolverhampton Wanderers</td>
</tr>
<tr>
  <td data-stat="date">2025-05-01</td>
  <td data-stat="home_team">Liverpool</td>
  <td data-stat="home_xg"></td>
  <td data-stat="score"></td>
  <td data-stat="away_xg"></td>
  <td data-stat="away_team">Everton</td>
</tr>
</tbody></table>
```

- [ ] **Step 2: Write the failing test**

Create `model/tests/test_fbref.py`:

```python
"""FBref match-log parsing (pure) + throttle/backoff reuse."""

from __future__ import annotations

from pathlib import Path

import httpx

from pitchodds.ingest.fbref import FbrefClient, MatchLogRow, parse_match_log

_FIXTURE = Path(__file__).parent / "fixtures" / "fbref_match_log.html"


def test_parse_match_log_extracts_rows_with_xg():
    rows = parse_match_log(_FIXTURE.read_text(encoding="utf-8"))
    assert rows == [
        MatchLogRow("2024-08-17", "Manchester City", "Chelsea", 2.3, 0.7),
        MatchLogRow("2024-08-18", "Arsenal", "Wolverhampton Wanderers", 1.1, 1.4),
    ]


def test_parse_match_log_skips_rows_without_xg():
    # The future fixture (empty xg cells) must not appear.
    rows = parse_match_log(_FIXTURE.read_text(encoding="utf-8"))
    assert all(r.home_team != "Liverpool" for r in rows)
```

- [ ] **Step 3: Run it to verify it fails**

Run: `uv run pytest -q tests/test_fbref.py -x`
Expected: FAIL — `ImportError: cannot import name 'parse_match_log'`.

- [ ] **Step 4: Implement `fbref.py` (parser + client)**

Create `model/src/pitchodds/ingest/fbref.py`:

```python
"""Throttled FBref client + pure match-log parser (xG per match).

FBref publishes per-competition-season "Scores & Fixtures" pages whose table cells carry
``data-stat`` attributes (date, home_team, home_xg, away_xg, away_team). We parse those with the
stdlib HTML parser (no extra deps) and only keep rows that have BOTH xG values (played matches).
The HTTP client reuses the throttle / 429-backoff discipline of the football-data client and caches
fetched pages on disk so re-runs during development don't re-hit FBref.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

import httpx

FBREF_BASE = "https://fbref.com"


@dataclass(frozen=True)
class MatchLogRow:
    date: str  # ISO yyyy-mm-dd as printed by FBref
    home_team: str
    away_team: str
    xg_home: float
    xg_away: float


class _MatchLogParser(HTMLParser):
    """Collect <td data-stat=...> text per <tr>, emitting one dict of cells per row."""

    _WANT = {"date", "home_team", "home_xg", "away_xg", "away_team"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[dict[str, str]] = []
        self._cur: dict[str, str] | None = None
        self._stat: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = dict(attrs)
        if tag == "tr":
            self._cur = {}
        elif tag in ("td", "th") and self._cur is not None:
            stat = a.get("data-stat")
            self._stat = stat if stat in self._WANT else None
            if self._stat:
                self._cur.setdefault(self._stat, "")

    def handle_data(self, data: str) -> None:
        if self._stat and self._cur is not None:
            self._cur[self._stat] += data.strip()

    def handle_endtag(self, tag: str) -> None:
        if tag in ("td", "th"):
            self._stat = None
        elif tag == "tr" and self._cur is not None:
            self.rows.append(self._cur)
            self._cur = None


def parse_match_log(html: str) -> list[MatchLogRow]:
    """Parse an FBref Scores & Fixtures page into played-match rows (both xG present)."""
    parser = _MatchLogParser()
    parser.feed(html)
    out: list[MatchLogRow] = []
    for c in parser.rows:
        xh, xa = c.get("home_xg", ""), c.get("away_xg", "")
        if not xh or not xa:
            continue  # unplayed / non-data row
        try:
            out.append(
                MatchLogRow(
                    date=c["date"],
                    home_team=c["home_team"],
                    away_team=c["away_team"],
                    xg_home=float(xh),
                    xg_away=float(xa),
                )
            )
        except (KeyError, ValueError):
            continue
    return out


class FbrefClient:
    """Throttled GET with 429 backoff + on-disk page cache. Clock/sleep injectable for tests."""

    def __init__(
        self,
        *,
        min_interval: float = 6.0,
        max_retries: int = 5,
        cache_dir: Path | None = None,
        transport: httpx.BaseTransport | None = None,
        monotonic: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._min_interval = min_interval
        self._max_retries = max_retries
        self._cache_dir = cache_dir
        self._monotonic = monotonic
        self._sleep = sleep
        self._last_request_at: float | None = None
        self._http = httpx.Client(
            base_url=FBREF_BASE,
            headers={"User-Agent": "pitchodds/1.0 (+research; contact via repo)"},
            timeout=30.0,
            transport=transport,
            follow_redirects=True,
        )

    def __enter__(self) -> FbrefClient:
        return self

    def __exit__(self, *exc: object) -> None:
        self._http.close()

    def _throttle(self) -> None:
        if self._last_request_at is not None:
            wait = self._min_interval - (self._monotonic() - self._last_request_at)
            if wait > 0:
                self._sleep(wait)
        self._last_request_at = self._monotonic()

    def get_html(self, path: str) -> str:
        """GET ``path`` and return HTML text; served from cache if present."""
        cache_file = None
        if self._cache_dir is not None:
            cache_file = self._cache_dir / (path.strip("/").replace("/", "_") + ".html")
            if cache_file.exists():
                return cache_file.read_text(encoding="utf-8")

        for attempt in range(self._max_retries + 1):
            self._throttle()
            resp = self._http.get(path)
            if resp.status_code == 429:
                if attempt == self._max_retries:
                    raise RuntimeError(f"FBref rate limited after {attempt + 1} attempts: {path}")
                retry_after = resp.headers.get("Retry-After")
                self._sleep(float(retry_after) if retry_after and retry_after.isdigit() else 2**attempt)
                continue
            if resp.status_code >= 400:
                raise RuntimeError(f"GET {path} failed: {resp.status_code}")
            if cache_file is not None:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_text(resp.text, encoding="utf-8")
            return resp.text
        raise RuntimeError(f"Exhausted retries for {path}")  # pragma: no cover

    def match_log(self, path: str) -> list[MatchLogRow]:
        return parse_match_log(self.get_html(path))


def _unused(_: Any) -> None:  # keep ``Any`` import meaningful if trimmed later
    return None
```

> Note: drop the `_unused`/`Any` helper if it trips ruff's unused checks — it exists only to keep the import list honest; remove both if not needed.

- [ ] **Step 5: Run the parser tests**

Run: `uv run pytest -q tests/test_fbref.py -x`
Expected: PASS (2 tests).

- [ ] **Step 6: Add throttle/backoff tests (reuse the FakeClock pattern)**

Append to `model/tests/test_fbref.py`:

```python
class FakeClock:
    def __init__(self) -> None:
        self.t = 0.0
        self.sleeps: list[float] = []

    def monotonic(self) -> float:
        return self.t

    def sleep(self, dt: float) -> None:
        self.sleeps.append(dt)
        self.t += dt


def _client(clock: FakeClock, handler) -> FbrefClient:
    return FbrefClient(
        min_interval=6.0,
        transport=httpx.MockTransport(handler),
        monotonic=clock.monotonic,
        sleep=clock.sleep,
    )


def test_second_request_is_spaced_to_min_interval():
    clock = FakeClock()
    c = _client(clock, lambda req: httpx.Response(200, text="<table></table>"))
    c.get_html("/a")
    c.get_html("/b")
    assert clock.sleeps == [6.0]


def test_429_is_retried_then_succeeds():
    clock = FakeClock()
    state = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        state["n"] += 1
        if state["n"] == 1:
            return httpx.Response(429, headers={"Retry-After": "1"})
        return httpx.Response(200, text="<table></table>")

    c = _client(clock, handler)
    assert c.get_html("/x") == "<table></table>"
    assert state["n"] == 2 and 1.0 in clock.sleeps
```

- [ ] **Step 7: Run all FBref tests, lint, format**

Run: `uv run pytest -q tests/test_fbref.py && uv run ruff check src/pitchodds/ingest/fbref.py tests/test_fbref.py && uv run black --check src/pitchodds/ingest/fbref.py tests/test_fbref.py`
Expected: PASS; ruff/black clean. (If `_unused`/`Any` trips ruff, delete both and re-run.)

- [ ] **Step 8: Commit**

```bash
git add model/src/pitchodds/ingest/fbref.py model/tests/test_fbref.py model/tests/fixtures/fbref_match_log.html
git commit -m "feat(ingest): FBref throttled client + match-log xG parser"
```

---

## Phase 2 — Crosswalk + ingest job

### Task 3: Team crosswalk (fuzzy propose + load)

Uses the stdlib `difflib.SequenceMatcher` (no new deps). Names are normalised (lowercased, accent-stripped, common suffixes removed) before matching.

**Files:**
- Create: `model/src/pitchodds/ingest/crosswalk.py`
- Create: `model/tests/test_crosswalk.py`

- [ ] **Step 1: Write the failing test**

Create `model/tests/test_crosswalk.py`:

```python
"""Fuzzy crosswalk proposal + CSV load/round-trip."""

from __future__ import annotations

from pitchodds.ingest.crosswalk import load_crosswalk, normalise, propose_crosswalk


def test_normalise_strips_accents_case_and_suffixes():
    assert normalise("Atlético Madrid") == "atletico madrid"
    assert normalise("Wolverhampton Wanderers FC") == "wolverhampton wanderers"


def test_propose_matches_obvious_names():
    teams = {65: "Manchester City", 57: "Arsenal", 86: "Real Madrid"}
    fbref = ["Manchester City", "Arsenal FC", "Real Madrid"]
    proposed = propose_crosswalk(fbref, teams, competition_id=2021)
    by_fbref = {p.fbref_name: p.football_data_id for p in proposed}
    assert by_fbref == {"Manchester City": 65, "Arsenal FC": 57, "Real Madrid": 86}
    assert all(p.score >= 0.6 for p in proposed)


def test_load_crosswalk_round_trips(tmp_path):
    csv = tmp_path / "xref.csv"
    csv.write_text(
        "football_data_id,fbref_name,competition_id\n65,Manchester City,2021\n57,Arsenal FC,2021\n",
        encoding="utf-8",
    )
    xref = load_crosswalk(csv)
    assert xref[(2021, "Manchester City")] == 65
    assert xref[(2021, "Arsenal FC")] == 57
```

- [ ] **Step 2: Run it to verify it fails**

Run: `uv run pytest -q tests/test_crosswalk.py -x`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `crosswalk.py`**

Create `model/src/pitchodds/ingest/crosswalk.py`:

```python
"""FBref ↔ football-data.org team crosswalk.

``propose_crosswalk`` fuzzy-matches FBref squad names to our ``teams`` rows for one competition
(a human verifies the output once). ``load_crosswalk`` reads the verified, checked-in CSV. The CSV
is the source of truth — unknown FBref names are reported by the ingest job, never guessed.
"""

from __future__ import annotations

import csv
import unicodedata
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import Path

_SUFFIXES = (" fc", " cf", " sc", " afc", " club", " wanderers fc")


def normalise(name: str) -> str:
    """Lowercase, strip accents, collapse whitespace, drop a trailing club suffix."""
    decomposed = unicodedata.normalize("NFKD", name)
    ascii_name = "".join(c for c in decomposed if not unicodedata.combining(c))
    out = " ".join(ascii_name.lower().split())
    for suf in sorted(_SUFFIXES, key=len, reverse=True):
        if out.endswith(suf):
            out = out[: -len(suf)].strip()
            break
    return out


@dataclass(frozen=True)
class Proposal:
    competition_id: int
    fbref_name: str
    football_data_id: int
    our_name: str
    score: float


def propose_crosswalk(
    fbref_names: Sequence[str], teams: Mapping[int, str], *, competition_id: int
) -> list[Proposal]:
    """For each FBref name, pick the best-matching team by normalised-name similarity."""
    norm_teams = [(tid, name, normalise(name)) for tid, name in teams.items()]
    proposals: list[Proposal] = []
    for fb in fbref_names:
        nfb = normalise(fb)
        best_tid, best_name, best_score = -1, "", 0.0
        for tid, name, nname in norm_teams:
            score = SequenceMatcher(None, nfb, nname).ratio()
            if score > best_score:
                best_tid, best_name, best_score = tid, name, score
        proposals.append(Proposal(competition_id, fb, best_tid, best_name, round(best_score, 3)))
    return proposals


def load_crosswalk(path: str | Path) -> dict[tuple[int, str], int]:
    """Load the verified CSV into {(competition_id, fbref_name): football_data_id}."""
    xref: dict[tuple[int, str], int] = {}
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            xref[(int(row["competition_id"]), row["fbref_name"])] = int(row["football_data_id"])
    return xref
```

- [ ] **Step 4: Run, lint, format, commit**

Run: `uv run pytest -q tests/test_crosswalk.py && uv run ruff check src/pitchodds/ingest/crosswalk.py tests/test_crosswalk.py && uv run black --check src/pitchodds/ingest/crosswalk.py tests/test_crosswalk.py`
Expected: PASS; clean.

```bash
git add model/src/pitchodds/ingest/crosswalk.py model/tests/test_crosswalk.py
git commit -m "feat(ingest): fuzzy team crosswalk propose + CSV loader"
```

### Task 4: xG join (pure)

**Files:**
- Create: `model/src/pitchodds/ingest/xg_join.py`
- Create: `model/tests/test_xg_join.py`

- [ ] **Step 1: Write the failing test**

Create `model/tests/test_xg_join.py`:

```python
"""Joining FBref rows to our matches via the crosswalk + team-pair + date (±1 day)."""

from __future__ import annotations

from pitchodds.ingest.fbref import MatchLogRow
from pitchodds.ingest.xg_join import OurMatch, join_xg


XREF = {(2021, "Manchester City"): 65, (2021, "Chelsea"): 61, (2021, "Arsenal FC"): 57}
OURS = [
    OurMatch(id=1001, competition_id=2021, home_team_id=65, away_team_id=61, date="2024-08-17"),
    OurMatch(id=1002, competition_id=2021, home_team_id=57, away_team_id=61, date="2024-08-19"),
]


def test_join_matches_on_team_pair_and_exact_date():
    rows = [MatchLogRow("2024-08-17", "Manchester City", "Chelsea", 2.3, 0.7)]
    matched, unmatched = join_xg(rows, OURS, XREF, competition_id=2021)
    assert matched == [{"match_id": 1001, "xg_home": 2.3, "xg_away": 0.7}]
    assert unmatched == []


def test_join_tolerates_one_day_off():
    rows = [MatchLogRow("2024-08-18", "Arsenal FC", "Chelsea", 1.1, 1.4)]  # ours is 08-19
    matched, unmatched = join_xg(rows, OURS, XREF, competition_id=2021)
    assert matched == [{"match_id": 1002, "xg_home": 1.1, "xg_away": 1.4}]


def test_unmapped_or_unmatched_rows_are_reported_not_dropped_silently():
    rows = [
        MatchLogRow("2024-08-17", "Unknown Team", "Chelsea", 1.0, 1.0),  # not in xref
        MatchLogRow("2030-01-01", "Manchester City", "Chelsea", 1.0, 1.0),  # no date match
    ]
    matched, unmatched = join_xg(rows, OURS, XREF, competition_id=2021)
    assert matched == []
    assert len(unmatched) == 2
```

- [ ] **Step 2: Run it to verify it fails**

Run: `uv run pytest -q tests/test_xg_join.py -x`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `xg_join.py`**

Create `model/src/pitchodds/ingest/xg_join.py`:

```python
"""Pure join of FBref match-log rows to our matches.

Map FBref squad names → our team ids via the crosswalk, then match each FBref row to one of our
matches by (home_team_id, away_team_id) and a date within ±1 day (FBref/our kickoff dates can
differ by a day across timezones). Rows that can't be mapped or matched are returned separately so
the caller can log them — they are never silently dropped (correctness rule).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta

from .fbref import MatchLogRow


@dataclass(frozen=True)
class OurMatch:
    id: int
    competition_id: int
    home_team_id: int
    away_team_id: int
    date: str  # yyyy-mm-dd (the matches.utc_date calendar day)


def _d(s: str) -> date:
    return date.fromisoformat(s[:10])


def join_xg(
    fbref_rows: Sequence[MatchLogRow],
    our_matches: Sequence[OurMatch],
    xref: Mapping[tuple[int, str], int],
    *,
    competition_id: int,
) -> tuple[list[dict], list[dict]]:
    """Return (matched_rows_for_upsert, unmatched_rows_for_logging)."""
    by_pair: dict[tuple[int, int], list[OurMatch]] = {}
    for m in our_matches:
        by_pair.setdefault((m.home_team_id, m.away_team_id), []).append(m)

    matched: list[dict] = []
    unmatched: list[dict] = []
    for r in fbref_rows:
        hid = xref.get((competition_id, r.home_team))
        aid = xref.get((competition_id, r.away_team))
        if hid is None or aid is None:
            unmatched.append({"reason": "unmapped_team", "row": r})
            continue
        candidates = by_pair.get((hid, aid), [])
        hit = next((m for m in candidates if abs((_d(m.date) - _d(r.date)).days) <= 1), None)
        if hit is None:
            unmatched.append({"reason": "no_date_match", "row": r})
            continue
        matched.append({"match_id": hit.id, "xg_home": r.xg_home, "xg_away": r.xg_away})
    return matched, unmatched
```

- [ ] **Step 4: Run, lint, format, commit**

Run: `uv run pytest -q tests/test_xg_join.py && uv run ruff check src/pitchodds/ingest/xg_join.py tests/test_xg_join.py && uv run black --check src/pitchodds/ingest/xg_join.py tests/test_xg_join.py`
Expected: PASS; clean.

```bash
git add model/src/pitchodds/ingest/xg_join.py model/tests/test_xg_join.py
git commit -m "feat(ingest): pure FBref→matches xG join (team-pair + date ±1d)"
```

### Task 5: Crosswalk-builder + ingest scripts + backfill

Scripts orchestrate the tested pure functions; they are run manually, not unit-tested. Each FBref season match-log path is configured per competition.

**Files:**
- Create: `model/scripts/build_xg_crosswalk.py`
- Create: `model/scripts/run_ingest_xg.py`
- Create: `model/data/fbref_team_xref.csv` (generated, then human-verified)
- Create: `model/src/pitchodds/ingest/fbref_paths.py` (competition → FBref match-log path template)

- [ ] **Step 1: Map competitions to FBref match-log paths**

Create `model/src/pitchodds/ingest/fbref_paths.py`. Each value is an FBref "Scores & Fixtures" path template with a `{season}` placeholder (FBref season label, e.g. `2024-2025`). IDs are our football-data.org competition ids. Fill the FBref comp ids/slugs from FBref (look each up once):

```python
"""FBref Scores & Fixtures path templates per football-data.org competition id.

`{season}` is FBref's season label, e.g. '2024-2025' (single-year tournaments use the start year,
e.g. '2024'). Long-tail competitions without FBref xG are simply absent — those fall back to goals.
"""

from __future__ import annotations

# football_data_competition_id -> (fbref_comp_id, slug)
FBREF_COMPS: dict[int, tuple[int, str]] = {
    2021: (9, "Premier-League"),         # PL
    2014: (12, "La-Liga"),               # PD
    2002: (20, "Bundesliga"),            # BL1
    2019: (11, "Serie-A"),               # SA
    2015: (13, "Ligue-1"),               # FL1
    2001: (8, "Champions-League"),       # CL
    2003: (23, "Eredivisie"),            # DED
    2017: (32, "Primeira-Liga"),         # PPL
    2016: (10, "Championship"),          # ELC
    2013: (24, "Serie-A"),               # BSA (Brazil)
    # 2000 (WC) / 2018 (EC): add FBref international comp ids if/when backfilling those.
}


def match_log_path(fbref_comp_id: int, slug: str, season: str) -> str:
    """e.g. /en/comps/9/2024-2025/schedule/2024-2025-Premier-League-Scores-and-Fixtures"""
    return f"/en/comps/{fbref_comp_id}/{season}/schedule/{season}-{slug}-Scores-and-Fixtures"
```

> Verify each `(fbref_comp_id, slug)` against FBref before backfilling that competition; a wrong id silently scrapes the wrong league (the unmatched-row log and the `w=0` control are the safety nets).

- [ ] **Step 2: Write the crosswalk builder**

Create `model/scripts/build_xg_crosswalk.py`:

```python
"""Auto-propose the FBref↔football-data team crosswalk → model/data/fbref_team_xref.csv.

Run from model/:  uv run python scripts/build_xg_crosswalk.py [competition_id ...]

For each competition, scrape one recent season's match-log, collect the distinct FBref squad names,
fuzzy-match them to our `teams` rows (restricted to teams that actually played in that competition),
and APPEND proposals to the CSV with a `score` column. A human then reviews low-score rows, fixes
them, and deletes the `score`/`our_name` columns' guidance — the committed CSV is the source of
truth. Re-running won't duplicate an existing (competition_id, fbref_name).
"""

from __future__ import annotations

import csv
import sys
from datetime import UTC, datetime
from pathlib import Path

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.ingest.crosswalk import propose_crosswalk
from pitchodds.ingest.fbref import FbrefClient
from pitchodds.ingest.fbref_paths import FBREF_COMPS, match_log_path

_XREF = Path(__file__).resolve().parents[1] / "data" / "fbref_team_xref.csv"
_CACHE = Path(__file__).resolve().parents[1] / ".fbref_cache"


def _recent_season_label() -> str:
    now = datetime.now(UTC)
    start = now.year if now.month >= 8 else now.year - 1
    return f"{start}-{start + 1}"


def main() -> None:
    db = make_client(Settings.from_env())
    arg_ids = [int(a) for a in sys.argv[1:]]
    comp_ids = arg_ids or list(FBREF_COMPS)

    existing: set[tuple[int, str]] = set()
    if _XREF.exists():
        with open(_XREF, newline="", encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                existing.add((int(row["competition_id"]), row["fbref_name"]))

    _XREF.parent.mkdir(parents=True, exist_ok=True)
    write_header = not _XREF.exists()
    with FbrefClient(cache_dir=_CACHE) as fb, open(_XREF, "a", newline="", encoding="utf-8") as out:
        writer = csv.writer(out)
        if write_header:
            writer.writerow(["football_data_id", "fbref_name", "competition_id", "our_name", "score"])
        for cid in comp_ids:
            if cid not in FBREF_COMPS:
                continue
            teams = {
                t["id"]: t["name"]
                for t in db.table("teams").select("id, name").execute().data
            }  # NOTE: restrict to this competition's teams if a teams↔competition link exists.
            fbref_comp_id, slug = FBREF_COMPS[cid]
            rows = fb.match_log(match_log_path(fbref_comp_id, slug, _recent_season_label()))
            names = sorted({n for r in rows for n in (r.home_team, r.away_team)})
            for p in propose_crosswalk(names, teams, competition_id=cid):
                if (cid, p.fbref_name) in existing:
                    continue
                writer.writerow([p.football_data_id, p.fbref_name, cid, p.our_name, p.score])
            print(f"comp {cid}: proposed {len(names)} squad names")


if __name__ == "__main__":
    main()
```

- [ ] **Step 3: Run the builder, then VERIFY the CSV by hand**

Run: `uv run python scripts/build_xg_crosswalk.py 2021`
Then open `model/data/fbref_team_xref.csv`: confirm every `score` is high and each `fbref_name`→`our_name` is correct; fix any wrong `football_data_id` by hand. Repeat per competition. This manual gate is required — do not skip it.

- [ ] **Step 4: Write the ingest job**

Create `model/scripts/run_ingest_xg.py`:

```python
"""Ingest FBref xG → match_xg (idempotent on match_id).

Run from model/:  uv run python scripts/run_ingest_xg.py [--seasons N] [competition_id ...]

For each competition and season, scrape the FBref match-log, map squad names via the verified
crosswalk, join to our FINISHED matches by team-pair + date (±1 day), and upsert match_xg. Every
unmapped/unmatched FBref row is logged (count + a sample) so coverage gaps are visible.
"""

from __future__ import annotations

import logging
import sys
from datetime import UTC, datetime
from pathlib import Path

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.ingest.crosswalk import load_crosswalk
from pitchodds.ingest.fbref import FbrefClient
from pitchodds.ingest.fbref_paths import FBREF_COMPS, match_log_path
from pitchodds.ingest.xg_join import OurMatch, join_xg

logger = logging.getLogger("pitchodds.ingest_xg")
_XREF = Path(__file__).resolve().parents[1] / "data" / "fbref_team_xref.csv"
_CACHE = Path(__file__).resolve().parents[1] / ".fbref_cache"


def _seasons(n: int) -> list[str]:
    now = datetime.now(UTC)
    start = now.year if now.month >= 8 else now.year - 1
    return [f"{y}-{y + 1}" for y in range(start - n + 1, start + 1)]


def _our_matches(db, competition_id: int) -> list[OurMatch]:
    rows = (
        db.table("matches")
        .select("id, competition_id, home_team_id, away_team_id, utc_date, status")
        .eq("competition_id", competition_id)
        .eq("status", "FINISHED")
        .execute()
        .data
    )
    return [
        OurMatch(r["id"], r["competition_id"], r["home_team_id"], r["away_team_id"], r["utc_date"][:10])
        for r in rows
        if r["home_team_id"] and r["away_team_id"]
    ]


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    args = sys.argv[1:]
    n_seasons = 3
    if "--seasons" in args:
        i = args.index("--seasons")
        n_seasons = int(args[i + 1])
        args = args[:i] + args[i + 2 :]
    comp_ids = [int(a) for a in args] or list(FBREF_COMPS)

    xref = load_crosswalk(_XREF)
    db = make_client(Settings.from_env())
    with FbrefClient(cache_dir=_CACHE) as fb:
        for cid in comp_ids:
            if cid not in FBREF_COMPS:
                continue
            fbref_comp_id, slug = FBREF_COMPS[cid]
            ours = _our_matches(db, cid)
            rows, unmatched_total = [], 0
            for season in _seasons(n_seasons):
                fb_rows = fb.match_log(match_log_path(fbref_comp_id, slug, season))
                matched, unmatched = join_xg(fb_rows, ours, xref, competition_id=cid)
                rows.extend(matched)
                unmatched_total += len(unmatched)
                if unmatched:
                    sample = unmatched[0]["row"]
                    logger.warning(
                        "comp %d %s: %d unmatched (e.g. %s vs %s %s)",
                        cid, season, len(unmatched), sample.home_team, sample.away_team, sample.date,
                    )
            n = upsert(db, "match_xg", rows, on_conflict="match_id")
            logger.info("comp %d: upserted %d xG rows (%d unmatched across seasons)", cid, n, unmatched_total)


if __name__ == "__main__":
    main()
```

- [ ] **Step 5: Backfill 3 seasons and sanity-check coverage**

Run: `uv run python scripts/run_ingest_xg.py --seasons 3 2021`
Expected: log shows upserted rows ≫ unmatched; spot-check a few `match_xg` rows against FBref. Then run the rest: `uv run python scripts/run_ingest_xg.py --seasons 3`.

- [ ] **Step 6: Commit**

```bash
git add model/scripts/build_xg_crosswalk.py model/scripts/run_ingest_xg.py model/src/pitchodds/ingest/fbref_paths.py model/data/fbref_team_xref.csv
git commit -m "feat(ingest): FBref xG crosswalk builder + match_xg ingest job"
```

---

## Phase 3 — xG-blend fitter

### Task 6: Carry xG on `MatchResult` + attach it in the runner

**Files:**
- Modify: `model/src/pitchodds/model/dixon_coles.py` (the `MatchResult` dataclass)
- Modify: `model/src/pitchodds/eval/runner.py`
- Test: `model/tests/test_xg_blend.py` (created in Task 7; the runner change is covered by Task 8's experiment test + a quick manual check here)

- [ ] **Step 1: Extend `MatchResult` with optional xG (backward-compatible defaults)**

In `model/src/pitchodds/model/dixon_coles.py`, change the dataclass:

```python
@dataclass(frozen=True)
class MatchResult:
    """A finished match used for fitting."""

    home_team_id: int
    away_team_id: int
    home_goals: int
    away_goals: int
    utc_date: datetime
    xg_home: float | None = None
    xg_away: float | None = None
```

- [ ] **Step 2: Verify nothing breaks (defaults are additive)**

Run: `uv run pytest -q tests/test_dixon_coles.py tests/test_backtest.py`
Expected: PASS (existing positional constructions still valid; new fields default to None).

- [ ] **Step 3: Attach xG in the runner and add a `with_xg` switch**

In `model/src/pitchodds/eval/runner.py`: add `id` to the `select` in `fetch_finished`, add an xG fetch, and thread xG into `to_results`. Replace `to_results` and add an xG fetch helper:

```python
def fetch_match_xg(db: Client, match_ids: list[int]) -> dict[int, tuple[float, float]]:
    """match_id -> (xg_home, xg_away) for the given matches (empty if the table is empty)."""
    out: dict[int, tuple[float, float]] = {}
    for i in range(0, len(match_ids), 200):
        chunk = match_ids[i : i + 200]
        rows = (
            db.table("match_xg").select("match_id, xg_home, xg_away").in_("match_id", chunk).execute().data
        )
        for r in rows:
            out[r["match_id"]] = (r["xg_home"], r["xg_away"])
    return out


def to_results(rows: list[dict], xg: dict[int, tuple[float, float]] | None = None) -> list[MatchResult]:
    xg = xg or {}
    out: list[MatchResult] = []
    for r in rows:
        if r["home_goals"] is None or r["away_goals"] is None:
            continue
        xh, xa = xg.get(r["id"], (None, None))
        out.append(
            MatchResult(
                home_team_id=r["home_team_id"],
                away_team_id=r["away_team_id"],
                home_goals=r["home_goals"],
                away_goals=r["away_goals"],
                utc_date=parse_dt(r["utc_date"]),
                xg_home=xh,
                xg_away=xa,
            )
        )
    return out
```

Add `id` to the `fetch_finished` select string (so `r["id"]` exists), and update `backtest_competition` to optionally attach xG:

```python
def backtest_competition(
    db: Client, competition_id: int, *, fitter: ScorelineFitter = DixonColesModel.fit, with_xg: bool = False
) -> BacktestResult | None:
    rows = fetch_finished(db, competition_id)
    xg = fetch_match_xg(db, [r["id"] for r in rows]) if with_xg else None
    results = to_results(rows, xg)
    if len(results) < WARMUP_MATCHES + MIN_TEST_MATCHES:
        logger.warning("Competition %d: too little history (%d) — skipped", competition_id, len(results))
        return None
    latest_season = max(r["season_year"] for r in rows)
    test_dates = [parse_dt(r["utc_date"]) for r in rows if r["season_year"] == latest_season]
    result = walk_forward(
        results, warmup_matches=WARMUP_MATCHES, refit_every=REFIT_EVERY, min_test_date=min(test_dates), fitter=fitter
    )
    if result.n_test_matches < MIN_TEST_MATCHES:
        logger.warning("Competition %d: only %d test matches — skipped", competition_id, result.n_test_matches)
        return None
    return result
```

> `fetch_finished` must now `select("id, home_team_id, away_team_id, home_goals, away_goals, utc_date, season_year")`.

- [ ] **Step 4: Run runner-touching tests + lint/format**

Run: `uv run pytest -q tests/test_backtest.py && uv run ruff check src/pitchodds/eval/runner.py src/pitchodds/model/dixon_coles.py && uv run black --check src/pitchodds/eval/runner.py src/pitchodds/model/dixon_coles.py`
Expected: PASS; clean.

- [ ] **Step 5: Commit**

```bash
git add model/src/pitchodds/model/dixon_coles.py model/src/pitchodds/eval/runner.py
git commit -m "feat(eval): carry xG on MatchResult and attach it in backtest_competition(with_xg=)"
```

### Task 7: `XgBlendModel` (the fitter)

**Files:**
- Create: `model/src/pitchodds/model/xg_blend.py`
- Create: `model/tests/test_xg_blend.py`

- [ ] **Step 1: Write the failing tests**

Create `model/tests/test_xg_blend.py`:

```python
"""xG-blend fitter: w=0 ≡ Dixon-Coles exactly; blend shifts toward xG; missing xG falls back."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import numpy as np

from pitchodds.model.dixon_coles import DixonColesModel, MatchResult
from pitchodds.model.xg_blend import XgBlendModel, make_xg_blend_fitter


def _league(xg_scale_home: float = 1.0) -> list[MatchResult]:
    """A small round-robin; xG for home games is scaled to inject an xG≠goals signal."""
    cycle = [(1, 2, 3, 1), (2, 1, 2, 2), (1, 3, 4, 0), (3, 1, 0, 3), (2, 3, 2, 2), (3, 2, 1, 4)]
    start = datetime(2025, 1, 1, tzinfo=UTC)
    matches, day = [], 0
    for _ in range(12):
        for home, away, hg, ag in cycle:
            matches.append(
                MatchResult(home, away, hg, ag, start + timedelta(days=day),
                            xg_home=hg * xg_scale_home, xg_away=float(ag))
            )
            day += 1
    return matches


def test_w0_reproduces_dixon_coles_exactly():
    matches = _league()
    ref = matches[-1].utc_date + timedelta(days=1)
    dc = DixonColesModel.fit(matches, ref_date=ref)
    xb = XgBlendModel.fit(matches, ref_date=ref, w=0.0)
    p_dc = dc.predict(1, 2).markets
    p_xb = xb.predict(1, 2).markets
    for k in ("p_home", "p_draw", "p_away", "p_over_25", "p_btts_yes"):
        assert np.isclose(p_dc[k], p_xb[k], atol=1e-9)


def test_blend_shifts_strength_toward_xg():
    # Home xG inflated 1.5x vs goals -> w=1 should raise predicted home strength vs w=0.
    matches = _league(xg_scale_home=1.5)
    ref = matches[-1].utc_date + timedelta(days=1)
    lam0 = XgBlendModel.fit(matches, ref_date=ref, w=0.0).lambdas(1, 2)[0]
    lam1 = XgBlendModel.fit(matches, ref_date=ref, w=1.0).lambdas(1, 2)[0]
    assert lam1 > lam0


def test_missing_xg_falls_back_to_goals():
    matches = [MatchResult(*m[:5]) for m in
               [(r.home_team_id, r.away_team_id, r.home_goals, r.away_goals, r.utc_date) for r in _league()]]
    ref = matches[-1].utc_date + timedelta(days=1)
    # All xG None -> even w=1 must equal the goal fit (nothing to blend toward).
    dc = DixonColesModel.fit(matches, ref_date=ref)
    xb = XgBlendModel.fit(matches, ref_date=ref, w=1.0)
    assert np.isclose(dc.predict(1, 2).markets["p_home"], xb.predict(1, 2).markets["p_home"], atol=1e-9)


def test_fitter_factory_matches_scorelinefitter_protocol():
    matches = _league()
    ref = matches[-1].utc_date + timedelta(days=1)
    fitter = make_xg_blend_fitter(0.5)
    model = fitter(matches, ref_date=ref, xi=0.0018, max_goals=10)
    s = model.predict(1, 2).markets
    assert 0.99 < s["p_home"] + s["p_draw"] + s["p_away"] < 1.01
    assert np.isclose(model.predict(1, 2).score_matrix.sum(), 1.0, atol=1e-6)
```

- [ ] **Step 2: Run to verify failure**

Run: `uv run pytest -q tests/test_xg_blend.py -x`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `xg_blend.py`**

Create `model/src/pitchodds/model/xg_blend.py`:

```python
"""Goals↔xG blend scoreline model — the xG experiment arm.

Strengths are estimated from a per-match blended target ``t = w·xG + (1-w)·goals`` (a match with no
xG contributes its goals, so it never biases the blend). At ``w=0`` we DELEGATE to DixonColesModel so
the control is reproduced exactly. For ``w>0`` we fit attack/defence/home-advantage on the continuous
blended targets by the same recency-weighted Poisson likelihood (``t·log λ − λ`` is valid for
continuous t), then fit the Dixon-Coles ρ on the ACTUAL integer goals with the strengths held fixed
(the low-score correction must reflect real scorelines). All markets are still summed from the
exact-score matrix. See spec: docs/superpowers/specs/2026-06-24-xg-features-design.md.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from datetime import datetime
from typing import Any

import numpy as np
from scipy.optimize import minimize, minimize_scalar

from .dixon_coles import (
    DEFAULT_MAX_GOALS,
    DEFAULT_XI,
    _LP_CLIP,
    DixonColesModel,
    MatchResult,
    Prediction,
    derive_markets,
    score_matrix,
    tau,
)


def _blended_targets(matches: Sequence[MatchResult], w: float) -> tuple[np.ndarray, np.ndarray]:
    """Per-match (home, away) targets: w·xG + (1-w)·goals, falling back to goals when xG is None."""
    th = np.empty(len(matches))
    ta = np.empty(len(matches))
    for i, m in enumerate(matches):
        if m.xg_home is None or m.xg_away is None:
            th[i], ta[i] = m.home_goals, m.away_goals
        else:
            th[i] = w * m.xg_home + (1 - w) * m.home_goals
            ta[i] = w * m.xg_away + (1 - w) * m.away_goals
    return th, ta


class XgBlendModel:
    """A fitted goals↔xG blend model for one competition (satisfies ScorelineModel)."""

    def __init__(self, attack, defense, home_adv, rho, xi, max_goals=DEFAULT_MAX_GOALS) -> None:
        self.attack = attack
        self.defense = defense
        self.home_adv = home_adv
        self.rho = rho
        self.xi = xi
        self.max_goals = max_goals
        self.team_ids = sorted(attack)

    @classmethod
    def fit(
        cls,
        matches: Iterable[MatchResult],
        *,
        ref_date: datetime,
        xi: float = DEFAULT_XI,
        max_goals: int = DEFAULT_MAX_GOALS,
        l2: float = 0.0,
        w: float = 0.0,
    ):
        matches = list(matches)
        if w <= 0.0:
            return DixonColesModel.fit(matches, ref_date=ref_date, xi=xi, max_goals=max_goals, l2=l2)

        team_ids = sorted({m.home_team_id for m in matches} | {m.away_team_id for m in matches})
        index = {tid: k for k, tid in enumerate(team_ids)}
        n = len(team_ids)
        home_idx = np.array([index[m.home_team_id] for m in matches])
        away_idx = np.array([index[m.away_team_id] for m in matches])
        th, ta = _blended_targets(matches, w)
        xg_int = np.array([m.home_goals for m in matches], dtype=float)  # real goals for rho
        yg_int = np.array([m.away_goals for m in matches], dtype=float)
        age = np.array([(ref_date - m.utc_date).total_seconds() / 86400.0 for m in matches])
        weights = np.exp(-xi * age)

        def neg_ll(params: np.ndarray) -> float:
            attack = params[:n] - params[:n].mean()
            defense = params[n : 2 * n]
            home_adv = params[2 * n]
            lam = np.exp(np.clip(attack[home_idx] + defense[away_idx] + home_adv, *_LP_CLIP))
            mu = np.exp(np.clip(attack[away_idx] + defense[home_idx], *_LP_CLIP))
            # Poisson log-lik on continuous blended targets (no tau here).
            ll = weights * (th * np.log(lam) - lam + ta * np.log(mu) - mu)
            penalty = l2 * float(attack @ attack + defense @ defense) if l2 else 0.0
            return -float(ll.sum()) + penalty

        x0 = np.zeros(2 * n + 1)
        x0[2 * n] = 0.25
        bounds = [(-3.0, 3.0)] * (2 * n) + [(-1.0, 2.0)]
        res = minimize(neg_ll, x0, method="L-BFGS-B", bounds=bounds)
        attack_arr = res.x[:n] - res.x[:n].mean()
        defense_arr = res.x[n : 2 * n]
        home_adv = float(res.x[2 * n])
        attack = {tid: float(attack_arr[index[tid]]) for tid in team_ids}
        defense = {tid: float(defense_arr[index[tid]]) for tid in team_ids}

        # Fit rho on ACTUAL integer goals with strengths fixed (1-D MLE, like bivariate_poisson).
        lam_g = np.exp(
            np.clip(np.array([attack[m.home_team_id] + defense[m.away_team_id] + home_adv
                              for m in matches]), *_LP_CLIP)
        )
        mu_g = np.exp(
            np.clip(np.array([attack[m.away_team_id] + defense[m.home_team_id] for m in matches]), *_LP_CLIP)
        )

        def neg_ll_rho(rho: float) -> float:
            t = np.clip(tau(xg_int, yg_int, lam_g, mu_g, rho), 1e-10, None)
            return -float((weights * np.log(t)).sum())

        rho = float(minimize_scalar(neg_ll_rho, bounds=(-0.5, 0.5), method="bounded").x)
        return cls(attack, defense, home_adv, rho, xi, max_goals)

    def knows_team(self, team_id: int) -> bool:
        return team_id in self.attack

    def lambdas(self, home_team_id: int, away_team_id: int) -> tuple[float, float]:
        lam = np.exp(self.attack[home_team_id] + self.defense[away_team_id] + self.home_adv)
        mu = np.exp(self.attack[away_team_id] + self.defense[home_team_id])
        return float(lam), float(mu)

    def predict(self, home_team_id: int, away_team_id: int) -> Prediction:
        lam, mu = self.lambdas(home_team_id, away_team_id)
        matrix = score_matrix(lam, mu, self.rho, self.max_goals)
        return Prediction(home_team_id, away_team_id, lam, mu, matrix, derive_markets(matrix))

    def to_params(self) -> dict[str, Any]:
        return {
            "attack": {str(t): v for t, v in self.attack.items()},
            "defense": {str(t): v for t, v in self.defense.items()},
            "home_adv": self.home_adv,
            "rho": self.rho,
            "xi": self.xi,
            "max_goals": self.max_goals,
        }


def make_xg_blend_fitter(w: float):
    """Return a ScorelineFitter bound to blend weight ``w`` (for walk_forward / backtest)."""

    def fitter(matches, *, ref_date, xi=DEFAULT_XI, max_goals=DEFAULT_MAX_GOALS):
        return XgBlendModel.fit(matches, ref_date=ref_date, xi=xi, max_goals=max_goals, w=w)

    return fitter
```

> If `_LP_CLIP` / `tau` / `score_matrix` aren't importable (underscore/private), confirm their names in `dixon_coles.py` and import accordingly; `_LP_CLIP`, `tau`, `score_matrix`, `derive_markets` all exist at module level there.

- [ ] **Step 4: Run the tests**

Run: `uv run pytest -q tests/test_xg_blend.py -v`
Expected: PASS (4 tests). The `w=0` test proves exact nesting; the blend test proves xG moves strengths.

- [ ] **Step 5: Lint, format, full suite, commit**

Run: `uv run ruff check src/pitchodds/model/xg_blend.py tests/test_xg_blend.py && uv run black --check src/pitchodds/model/xg_blend.py tests/test_xg_blend.py && uv run pytest -q`
Expected: clean; full suite green.

```bash
git add model/src/pitchodds/model/xg_blend.py model/tests/test_xg_blend.py
git commit -m "feat(model): goals<->xG blend scoreline fitter (w=0 == Dixon-Coles)"
```

---

## Phase 4 — Experiment + gate

### Task 8: `experiment_xg.py` + decision rule

**Files:**
- Create: `model/src/pitchodds/eval/xg_decision.py` (pure decision rule)
- Create: `model/tests/test_experiment_xg.py`
- Create: `model/scripts/experiment_xg.py`

- [ ] **Step 1: Write the failing decision-rule test**

Create `model/tests/test_experiment_xg.py`:

```python
"""The §6 per-competition decision rule (pure)."""

from __future__ import annotations

from pitchodds.eval.xg_decision import ArmResult, choose_weight


def _arm(w, rps, bo, bb):
    return ArmResult(w=w, rps=rps, brier_over25=bo, brier_btts=bb)


def test_picks_best_w_when_it_beats_control_and_does_not_worsen_totals():
    control = _arm(0.0, 0.200, 0.20, 0.24)
    arms = [control, _arm(0.25, 0.1985, 0.20, 0.24), _arm(0.5, 0.197, 0.2004, 0.2403)]
    chosen, _ = choose_weight(control, arms)
    assert chosen == 0.5  # 0.003 RPS gain, totals within +0.0005


def test_keeps_control_when_rps_gain_below_margin():
    control = _arm(0.0, 0.200, 0.20, 0.24)
    arms = [control, _arm(0.5, 0.1995, 0.20, 0.24)]  # only 0.0005 < 0.001
    chosen, _ = choose_weight(control, arms)
    assert chosen == 0.0


def test_rejects_w_that_worsens_totals_even_if_rps_improves():
    control = _arm(0.0, 0.200, 0.20, 0.24)
    arms = [control, _arm(0.5, 0.190, 0.2010, 0.24)]  # +0.001 O/U Brier > +0.0005 tol
    chosen, _ = choose_weight(control, arms)
    assert chosen == 0.0
```

- [ ] **Step 2: Run to verify failure**

Run: `uv run pytest -q tests/test_experiment_xg.py -x`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the decision rule**

Create `model/src/pitchodds/eval/xg_decision.py`:

```python
"""Pre-registered §6 decision rule for the xG experiment (pure, unit-tested).

Adopt the best w>0 for a competition only if it improves 1X2 RPS over the w=0 control by at least
RPS_MARGIN AND does not worsen the O/U 2.5 or BTTS Brier by more than BRIER_TOL each. Otherwise keep
the control (w=0).
"""

from __future__ import annotations

from dataclasses import dataclass

RPS_MARGIN = 0.001
BRIER_TOL = 0.0005


@dataclass(frozen=True)
class ArmResult:
    w: float
    rps: float
    brier_over25: float
    brier_btts: float


def choose_weight(control: ArmResult, arms: list[ArmResult]) -> tuple[float, ArmResult]:
    """Return (chosen_w, chosen_arm). Falls back to the control when no arm clears the rule."""
    eligible = [
        a
        for a in arms
        if a.w > 0.0
        and (control.rps - a.rps) >= RPS_MARGIN
        and (a.brier_over25 - control.brier_over25) <= BRIER_TOL
        and (a.brier_btts - control.brier_btts) <= BRIER_TOL
    ]
    if not eligible:
        return control.w, control
    best = min(eligible, key=lambda a: a.rps)  # lowest RPS among those that clear
    return best.w, best
```

- [ ] **Step 4: Run the test**

Run: `uv run pytest -q tests/test_experiment_xg.py -v`
Expected: PASS (3 tests).

- [ ] **Step 5: Write the experiment harness**

Create `model/scripts/experiment_xg.py`:

```python
"""xG experiment: per-competition w-sweep through the leak-free walk-forward, then §6 decision.

Run from model/:  uv run python scripts/experiment_xg.py

READ-ONLY against the DB except for writing model/data/xg_weights.json. For each competition and each
w in {0, .25, .5, .75, 1}, backtest with the xG-blend fitter, then apply the pre-registered rule
(eval/xg_decision.py). Prints a per-competition table and writes the chosen w per competition.
"""

from __future__ import annotations

import json
from pathlib import Path

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.eval.runner import backtest_competition
from pitchodds.eval.xg_decision import ArmResult, choose_weight
from pitchodds.model.xg_blend import make_xg_blend_fitter

_WEIGHTS = (0.0, 0.25, 0.5, 0.75, 1.0)
_OUT = Path(__file__).resolve().parents[1] / "data" / "xg_weights.json"


def main() -> None:
    db = make_client(Settings.from_env())
    comp_ids = sorted(c["id"] for c in db.table("competitions").select("id").execute().data)

    chosen: dict[str, float] = {}
    print(f"\n{'comp':>5} " + " ".join(f"w={w:<4}" for w in _WEIGHTS) + "  -> chosen")
    for cid in comp_ids:
        arms = []
        for w in _WEIGHTS:
            res = backtest_competition(db, cid, fitter=make_xg_blend_fitter(w), with_xg=True)
            if res is None:
                arms = []
                break
            arms.append(ArmResult(w, res.model.rps, res.model.brier_over25, res.model.brier_btts))
        if not arms:
            continue
        control = arms[0]
        w, _ = choose_weight(control, arms)
        chosen[str(cid)] = w
        cells = " ".join(f"{a.rps:.4f}" for a in arms)
        print(f"{cid:>5} {cells}  -> w={w} (control {control.rps:.4f})")

    _OUT.write_text(json.dumps(chosen, indent=2), encoding="utf-8")
    n_adopt = sum(1 for w in chosen.values() if w > 0)
    print(f"\nAdopted w>0 in {n_adopt}/{len(chosen)} competitions. Wrote {_OUT}.")


if __name__ == "__main__":
    main()
```

- [ ] **Step 6: Run the experiment and record findings**

Run: `uv run python scripts/experiment_xg.py`
Then paste the per-competition table into the spec's §10 Findings, note which competitions adopt `w>0`, and write the ship-or-stop verdict. `model/data/xg_weights.json` now holds the chosen weights.

- [ ] **Step 7: Lint, format, full suite, commit**

Run: `uv run ruff check . && uv run black --check src tests scripts && uv run pytest -q`
Expected: clean; full suite green.

```bash
git add model/src/pitchodds/eval/xg_decision.py model/tests/test_experiment_xg.py model/scripts/experiment_xg.py model/data/xg_weights.json docs/superpowers/specs/2026-06-24-xg-features-design.md
git commit -m "feat(eval): xG w-sweep experiment + per-competition decision rule + findings"
```

---

## Phase 5 — Wire to production (only if a competition cleared)

### Task 9: Use the chosen per-competition `w` in `run_predict`

Skip this task entirely if §10 records a stop (no competition cleared) — keep the apparatus, change nothing in production.

**Files:**
- Modify: `model/src/pitchodds/model/dixon_coles.py` (no change) / `model/scripts/run_predict.py`

- [ ] **Step 1: Load weights and fetch xG in `run_predict.py`**

In `predict_competition`, after fetching `finished`, fetch xG and choose the fitter by competition. Add near the top of the module:

```python
import json
from pathlib import Path

from pitchodds.model.xg_blend import XgBlendModel

_XG_WEIGHTS = Path(__file__).resolve().parents[1] / "data" / "xg_weights.json"


def _load_xg_weights() -> dict[int, float]:
    if not _XG_WEIGHTS.exists():
        return {}
    return {int(k): float(v) for k, v in json.loads(_XG_WEIGHTS.read_text(encoding="utf-8")).items()}
```

- [ ] **Step 2: Attach xG to the `MatchResult` list and pick the fitter**

In `predict_competition`, replace the model-fit block. First fetch xG for the finished match ids:

```python
    from pitchodds.eval.runner import fetch_match_xg  # reuse the runner's xG fetch

    w = _load_xg_weights().get(competition_id, 0.0)
    xg = fetch_match_xg(db, [m["id"] for m in finished]) if w > 0 else {}
    results = [
        MatchResult(
            home_team_id=m["home_team_id"],
            away_team_id=m["away_team_id"],
            home_goals=m["home_goals"],
            away_goals=m["away_goals"],
            utc_date=_parse_dt(m["utc_date"]),
            xg_home=xg.get(m["id"], (None, None))[0],
            xg_away=xg.get(m["id"], (None, None))[1],
        )
        for m in finished
    ]
    l2 = COLD_START_L2 if len(results) < COLD_START_FINISHED else 0.0
    if w > 0:
        model = XgBlendModel.fit(results, ref_date=ref_date, xi=DEFAULT_XI, l2=l2, w=w)
        model_version = "xg_blend_v1"
    else:
        model = DixonColesModel.fit(results, ref_date=ref_date, xi=DEFAULT_XI, l2=l2)
        model_version = MODEL_VERSION
```

Then use `model_version` in the `model_runs` insert (replace the hardcoded `MODEL_VERSION`). Ensure `finished` is fetched with an `id` column (it already selects `id`).

- [ ] **Step 3: Smoke-test one competition end to end**

Run: `uv run python scripts/run_predict.py <a-competition-id-that-adopted-w>`
Expected: log shows it fit and wrote predictions; `model_runs.model_version` = `xg_blend_v1` for that competition.

- [ ] **Step 4: Lint, format, full suite, commit**

Run: `uv run ruff check . && uv run black --check src tests scripts && uv run pytest -q`
Expected: clean; green.

```bash
git add model/scripts/run_predict.py
git commit -m "feat(predict): use per-competition xG blend weight where it cleared the gate"
```

- [ ] **Step 5: Add the weekly incremental xG refresh to CI**

In the GitHub Actions workflow that runs the daily/weekly jobs, add a step (before predict) that refreshes the current season:

```yaml
      - name: Refresh FBref xG (current season)
        run: cd model && uv run python scripts/run_ingest_xg.py --seasons 1
```

Commit the workflow change.

---

## Self-Review notes (for the implementer)

- **Spec coverage:** §3 source/paths → Task 5 (`fbref_paths.py`); §4 data flow → Tasks 1–5; §5.5 blend (w=0 nested, ρ on goals) → Task 7; §6 decision rule → Task 8; §7 phases → Tasks 1–9; §11 weekly refresh → Task 9 Step 5. WC/EC fallback is automatic (absent from `FBREF_COMPS` → no xG → `w=0`).
- **Type consistency:** `MatchLogRow` (fbref.py) is consumed by `xg_join.py`; `OurMatch` (xg_join.py) is built in `run_ingest_xg.py`; `ArmResult`/`choose_weight` (xg_decision.py) are used by `experiment_xg.py`; `make_xg_blend_fitter(w)` returns the `ScorelineFitter` shape `(matches, *, ref_date, xi, max_goals)` matching `walk_forward`'s call.
- **Leak safety:** xG enters only via `MatchResult` for training matches inside `walk_forward`; the temporal cut is unchanged, so no new leak surface.
- **Idempotency:** `match_xg` upsert keys on `match_id`; re-running ingest overwrites, never duplicates.
```
