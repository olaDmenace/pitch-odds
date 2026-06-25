# Understat xG Source Adapter — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Swap the xG data source from the un-automatable FBref to Understat (JSON over plain HTTP, CI-friendly, top-5 leagues), reusing the blend model, join, crosswalk, schema, experiment, and decision rule unchanged.

**Architecture:** A new `understat.py` adapter (pure JSON parser + throttled client) produces the shared `XgRow` shape that the existing `join_xg` consumes. Ingest maps Understat team titles to our team ids via the same verified-crosswalk mechanism and upserts `match_xg`. Everything downstream (fitter, gate) is untouched.

**Tech Stack:** Python 3.11, httpx, numpy/scipy, supabase-py, ruff/black/pytest. Run all commands from `model/`.

**Spec:** `docs/superpowers/specs/2026-06-25-understat-xg-source-adapter.md`

---

## File Structure

- `model/src/pitchodds/ingest/xg_types.py` — **new**: shared `XgRow` dataclass.
- `model/src/pitchodds/ingest/fbref.py` — alias `MatchLogRow = XgRow` (keep FBref tests green).
- `model/src/pitchodds/ingest/xg_join.py` — consume `XgRow` instead of `MatchLogRow`.
- `model/src/pitchodds/ingest/understat.py` — **new**: `parse_dates_data` + `UnderstatClient`.
- `model/src/pitchodds/ingest/understat_leagues.py` — **new**: comp-id → Understat league slug.
- `model/src/pitchodds/ingest/crosswalk.py` — `load_crosswalk` reads `source_name` column.
- `model/scripts/build_understat_crosswalk.py` — **new**: auto-propose → `model/data/xg_team_xref.csv`.
- `model/scripts/run_ingest_xg.py` — retarget to Understat.
- Tests: `model/tests/test_understat.py`, `model/tests/fixtures/understat_league.html`; edits to `test_crosswalk.py`.

---

## Phase 1 — Shared `XgRow` type (refactor, tests stay green)

### Task 1: Extract `XgRow` and retarget the join

**Files:**
- Create: `model/src/pitchodds/ingest/xg_types.py`
- Modify: `model/src/pitchodds/ingest/fbref.py`
- Modify: `model/src/pitchodds/ingest/xg_join.py`

- [ ] **Step 1: Create the shared type**

Create `model/src/pitchodds/ingest/xg_types.py`:

```python
"""Source-neutral xG row: one played match with both teams' expected goals.

Produced by every xG source adapter (FBref, Understat) and consumed by xg_join, so the join and
crosswalk are independent of which provider supplied the numbers.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class XgRow:
    date: str  # yyyy-mm-dd
    home_team: str
    away_team: str
    xg_home: float
    xg_away: float
```

- [ ] **Step 2: Point fbref.py at the shared type (keep the `MatchLogRow` name as an alias)**

In `model/src/pitchodds/ingest/fbref.py`, delete the local `MatchLogRow` dataclass and its
`@dataclass`/import, and instead import + alias. Replace:

```python
from dataclasses import dataclass
```
with (only if `dataclass` is now unused elsewhere in the file — it is, after removing the class):
```python
from .xg_types import XgRow
```
Delete the block:
```python
@dataclass(frozen=True)
class MatchLogRow:
    date: str  # ISO yyyy-mm-dd as printed by FBref
    home_team: str
    away_team: str
    xg_home: float
    xg_away: float
```
and add, just after the imports:
```python
MatchLogRow = XgRow  # back-compat alias: FBref rows are the shared XgRow shape
```
In `parse_match_log`, change the constructed type from `MatchLogRow(...)` to `XgRow(...)` (identical fields). Leave everything else unchanged.

- [ ] **Step 3: Retarget the join to `XgRow`**

In `model/src/pitchodds/ingest/xg_join.py`:
- Change the import `from .fbref import MatchLogRow` to `from .xg_types import XgRow`.
- Change the `join_xg` signature param `fbref_rows: Sequence[MatchLogRow]` to `rows: Sequence[XgRow]`, and update the loop `for r in fbref_rows:` → `for r in rows:`.
- Update the module docstring's first line to "Pure join of xG-source rows to our matches."

- [ ] **Step 4: Run the existing tests (must stay green — proves the refactor is behaviour-preserving)**

Run: `uv run pytest -q tests/test_xg_join.py tests/test_fbref.py`
Expected: PASS (6 tests) — `test_xg_join.py` still imports `MatchLogRow` from `fbref` (now an alias) and constructs the same shape.

- [ ] **Step 5: Lint, format, commit**

Run: `uv run ruff check src/pitchodds/ingest && uv run black --check src/pitchodds/ingest`
Expected: clean. (If ruff flags an unused `dataclass` import in fbref.py, remove it.)

```bash
git add model/src/pitchodds/ingest/xg_types.py model/src/pitchodds/ingest/fbref.py model/src/pitchodds/ingest/xg_join.py
git commit -m "refactor(ingest): shared XgRow type so the join is source-neutral"
```

---

## Phase 2 — Understat adapter

### Task 2: Understat parser + client + league map

**Files:**
- Create: `model/src/pitchodds/ingest/understat.py`
- Create: `model/src/pitchodds/ingest/understat_leagues.py`
- Create: `model/tests/fixtures/understat_league.html`
- Create: `model/tests/test_understat.py`

- [ ] **Step 1: Write the fixture (includes an accented name + an unplayed match to skip)**

Create `model/tests/fixtures/understat_league.html`. Note the `\xHH` escapes and `isResult`
values are exactly how Understat encodes them:

```html
<html><body>
<script>
var datesData = JSON.parse('[{"id":"1","isResult":true,"h":{"id":"1","title":"Manchester City"},"a":{"id":"2","title":"Chelsea"},"goals":{"h":"2","a":"0"},"xG":{"h":"2.31","a":"0.74"},"datetime":"2024-08-17 16:30:00"},{"id":"2","isResult":true,"h":{"id":"3","title":"Atl\xc3\xa9tico Madrid"},"a":{"id":"4","title":"Sevilla"},"goals":{"h":"1","a":"1"},"xG":{"h":"1.10","a":"1.42"},"datetime":"2024-08-18 19:00:00"},{"id":"3","isResult":false,"h":{"id":"1","title":"Manchester City"},"a":{"id":"4","title":"Sevilla"},"goals":{"h":null,"a":null},"xG":{"h":null,"a":null},"datetime":"2025-05-01 14:00:00"}]');
</script>
</body></html>
```

- [ ] **Step 2: Write the failing tests**

Create `model/tests/test_understat.py`:

```python
"""Understat datesData parsing (pure) + throttle reuse."""

from __future__ import annotations

from pathlib import Path

import httpx

from pitchodds.ingest.understat import UnderstatClient, parse_dates_data
from pitchodds.ingest.xg_types import XgRow

_FIXTURE = Path(__file__).parent / "fixtures" / "understat_league.html"


def test_parse_dates_data_extracts_played_matches():
    rows = parse_dates_data(_FIXTURE.read_text(encoding="utf-8"))
    assert rows == [
        XgRow("2024-08-17", "Manchester City", "Chelsea", 2.31, 0.74),
        XgRow("2024-08-18", "Atlético Madrid", "Sevilla", 1.10, 1.42),
    ]


def test_parse_decodes_accented_team_names():
    rows = parse_dates_data(_FIXTURE.read_text(encoding="utf-8"))
    assert rows[1].home_team == "Atlético Madrid"  # \xc3\xa9 -> é


def test_parse_skips_unplayed_matches():
    rows = parse_dates_data(_FIXTURE.read_text(encoding="utf-8"))
    assert all(r.date != "2025-05-01" for r in rows)


class FakeClock:
    def __init__(self) -> None:
        self.t = 0.0
        self.sleeps: list[float] = []

    def monotonic(self) -> float:
        return self.t

    def sleep(self, dt: float) -> None:
        self.sleeps.append(dt)
        self.t += dt


def test_client_spaces_requests_and_parses():
    clock = FakeClock()
    html = _FIXTURE.read_text(encoding="utf-8")
    c = UnderstatClient(
        min_interval=3.0,
        transport=httpx.MockTransport(lambda req: httpx.Response(200, text=html)),
        monotonic=clock.monotonic,
        sleep=clock.sleep,
    )
    c.league_season("EPL", 2024)
    rows = c.league_season("EPL", 2024)
    assert clock.sleeps == [3.0]
    assert rows[0].home_team == "Manchester City"
```

- [ ] **Step 3: Run to verify failure**

Run: `uv run pytest -q tests/test_understat.py -x`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement `understat.py`**

Create `model/src/pitchodds/ingest/understat.py`:

```python
"""Throttled Understat client + pure datesData parser (xG per match).

Understat embeds each league-season's matches in a script as ``var datesData = JSON.parse('...')``.
The string is a JS string literal that escapes quotes and non-ASCII bytes as ``\\xHH``; we decode
those (``unicode_escape`` then re-interpret as UTF-8) before json.loads. Each played match
(``isResult``) yields one source-neutral XgRow. Plain HTTP, so this runs unattended in CI -- the
whole reason we use Understat over FBref. The client throttles politely and caches pages on disk.
"""

from __future__ import annotations

import json
import re
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx

from .xg_types import XgRow

UNDERSTAT_BASE = "https://understat.com"
_DATES = re.compile(r"datesData\s*=\s*JSON\.parse\('(.+?)'\)\s*;", re.DOTALL)


def _decode(raw: str) -> str:
    """Decode Understat's \\xHH-escaped JS string literal into real UTF-8 text."""
    return raw.encode("utf-8").decode("unicode_escape").encode("latin-1").decode("utf-8")


def parse_dates_data(html: str) -> list[XgRow]:
    """Parse an Understat league page into played-match XgRows."""
    m = _DATES.search(html)
    if not m:
        return []
    data: Any = json.loads(_decode(m.group(1)))
    matches = data if isinstance(data, list) else [x for v in data.values() for x in v]
    out: list[XgRow] = []
    for mt in matches:
        if not mt.get("isResult"):
            continue
        try:
            out.append(
                XgRow(
                    date=mt["datetime"][:10],
                    home_team=mt["h"]["title"],
                    away_team=mt["a"]["title"],
                    xg_home=float(mt["xG"]["h"]),
                    xg_away=float(mt["xG"]["a"]),
                )
            )
        except (KeyError, TypeError, ValueError):
            continue
    return out


class UnderstatClient:
    """Throttled GET with on-disk cache. Clock/sleep injectable for tests."""

    def __init__(
        self,
        *,
        min_interval: float = 3.0,
        max_retries: int = 4,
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
            base_url=UNDERSTAT_BASE,
            headers={"User-Agent": "pitchodds/1.0 (+research; contact via repo)"},
            timeout=30.0,
            transport=transport,
            follow_redirects=True,
        )

    def __enter__(self) -> UnderstatClient:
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
                    raise RuntimeError(f"Understat rate limited: {path}")
                self._sleep(2**attempt)
                continue
            if resp.status_code >= 400:
                raise RuntimeError(f"GET {path} failed: {resp.status_code}")
            if cache_file is not None:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_text(resp.text, encoding="utf-8")
            return resp.text
        raise RuntimeError(f"Exhausted retries for {path}")  # pragma: no cover

    def league_season(self, league: str, year: int) -> list[XgRow]:
        return parse_dates_data(self.get_html(f"/league/{league}/{year}"))
```

- [ ] **Step 5: Implement the league map**

Create `model/src/pitchodds/ingest/understat_leagues.py`:

```python
"""Understat league slug per football-data.org competition id (the top-5 Understat covers).

Understat seasons are labelled by their start year (e.g. 2024 = the 2024-2025 season). Competitions
absent here have no Understat xG and stay goal-only (the model falls back automatically).
"""

from __future__ import annotations

UNDERSTAT_LEAGUES: dict[int, str] = {
    2021: "EPL",  # Premier League
    2014: "La_liga",  # La Liga
    2002: "Bundesliga",  # Bundesliga
    2019: "Serie_A",  # Serie A (Italy)
    2015: "Ligue_1",  # Ligue 1
}


def season_start_year(*, year: int, month: int) -> int:
    """The start year of the most recent season that has kicked off (European Aug-May calendar)."""
    return year if month >= 8 else year - 1
```

- [ ] **Step 6: Run the Understat tests**

Run: `uv run pytest -q tests/test_understat.py -v`
Expected: PASS (4 tests), including the accented-name decode.

- [ ] **Step 7: Lint, format, commit**

Run: `uv run ruff check src/pitchodds/ingest/understat.py src/pitchodds/ingest/understat_leagues.py tests/test_understat.py && uv run black --check src/pitchodds/ingest/understat.py src/pitchodds/ingest/understat_leagues.py tests/test_understat.py`
Expected: clean.

```bash
git add model/src/pitchodds/ingest/understat.py model/src/pitchodds/ingest/understat_leagues.py model/tests/test_understat.py model/tests/fixtures/understat_league.html
git commit -m "feat(ingest): Understat xG adapter (JSON parser + throttled client)"
```

---

## Phase 3 — Crosswalk for Understat

### Task 3: Generic `source_name` crosswalk column

**Files:**
- Modify: `model/src/pitchodds/ingest/crosswalk.py`
- Modify: `model/tests/test_crosswalk.py`

- [ ] **Step 1: Update the failing test to the new column name**

In `model/tests/test_crosswalk.py`, change the round-trip test's CSV header and the unused
`our_name` column expectations to the generic schema:

```python
def test_load_crosswalk_round_trips(tmp_path):
    csv = tmp_path / "xref.csv"
    csv.write_text(
        "football_data_id,source_name,competition_id\n65,Manchester City,2021\n57,Arsenal FC,2021\n",
        encoding="utf-8",
    )
    xref = load_crosswalk(csv)
    assert xref[(2021, "Manchester City")] == 65
    assert xref[(2021, "Arsenal FC")] == 57
```

- [ ] **Step 2: Run to verify failure**

Run: `uv run pytest -q tests/test_crosswalk.py::test_load_crosswalk_round_trips -x`
Expected: FAIL — `KeyError: 'source_name'` (loader still reads `fbref_name`).

- [ ] **Step 3: Update the loader**

In `model/src/pitchodds/ingest/crosswalk.py`, change `load_crosswalk` to read `source_name`:

```python
def load_crosswalk(path: str | Path) -> dict[tuple[int, str], int]:
    """Load the verified CSV into {(competition_id, source_name): football_data_id}."""
    xref: dict[tuple[int, str], int] = {}
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            xref[(int(row["competition_id"]), row["source_name"])] = int(row["football_data_id"])
    return xref
```

- [ ] **Step 4: Run crosswalk tests**

Run: `uv run pytest -q tests/test_crosswalk.py`
Expected: PASS (3 tests).

- [ ] **Step 5: Lint, format, commit**

Run: `uv run ruff check src/pitchodds/ingest/crosswalk.py tests/test_crosswalk.py && uv run black --check src/pitchodds/ingest/crosswalk.py tests/test_crosswalk.py`
Expected: clean.

```bash
git add model/src/pitchodds/ingest/crosswalk.py model/tests/test_crosswalk.py
git commit -m "refactor(ingest): generic source_name crosswalk column"
```

### Task 4: Understat crosswalk builder

**Files:**
- Create: `model/scripts/build_understat_crosswalk.py`

- [ ] **Step 1: Write the builder (orchestration; the pure parts are already tested)**

Create `model/scripts/build_understat_crosswalk.py`:

```python
"""Auto-propose the Understat<->football-data team crosswalk -> model/data/xg_team_xref.csv.

Run from model/:  uv run python scripts/build_understat_crosswalk.py [competition_id ...]

Scrapes one recent season per league, collects distinct Understat titles, fuzzy-matches them to our
teams, and APPENDS proposals (with a score column) for one-time human verification. Re-running won't
duplicate an existing (competition_id, source_name). Understat is plain HTTP, so this runs here.
"""

from __future__ import annotations

import csv
import sys
from datetime import UTC, datetime
from pathlib import Path

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.ingest.crosswalk import propose_crosswalk
from pitchodds.ingest.understat import UnderstatClient
from pitchodds.ingest.understat_leagues import UNDERSTAT_LEAGUES, season_start_year

_XREF = Path(__file__).resolve().parents[1] / "data" / "xg_team_xref.csv"
_CACHE = Path(__file__).resolve().parents[1] / ".understat_cache"


def main() -> None:
    db = make_client(Settings.from_env())
    arg_ids = [int(a) for a in sys.argv[1:]]
    comp_ids = arg_ids or list(UNDERSTAT_LEAGUES)

    existing: set[tuple[int, str]] = set()
    if _XREF.exists():
        with open(_XREF, newline="", encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                existing.add((int(row["competition_id"]), row["source_name"]))

    _XREF.parent.mkdir(parents=True, exist_ok=True)
    write_header = not _XREF.exists()
    now = datetime.now(UTC)
    year = season_start_year(year=now.year, month=now.month)
    with (
        UnderstatClient(cache_dir=_CACHE) as us,
        open(_XREF, "a", newline="", encoding="utf-8") as out,
    ):
        writer = csv.writer(out)
        if write_header:
            writer.writerow(["football_data_id", "source_name", "competition_id", "our_name", "score"])
        for cid in comp_ids:
            if cid not in UNDERSTAT_LEAGUES:
                continue
            teams = {t["id"]: t["name"] for t in db.table("teams").select("id, name").execute().data}
            rows = us.league_season(UNDERSTAT_LEAGUES[cid], year)
            names = sorted({n for r in rows for n in (r.home_team, r.away_team)})
            for p in propose_crosswalk(names, teams, competition_id=cid):
                if (cid, p.fbref_name) in existing:
                    continue
                writer.writerow([p.football_data_id, p.fbref_name, cid, p.our_name, p.score])
            print(f"comp {cid} ({UNDERSTAT_LEAGUES[cid]}): proposed {len(names)} titles")


if __name__ == "__main__":
    main()
```

> Note: `Proposal.fbref_name` still holds the source name (it's the field name in `crosswalk.py`); the CSV column is `source_name`. Leave the dataclass field name as-is to avoid churn.

- [ ] **Step 2: Lint, format, commit**

Run: `uv run ruff check scripts/build_understat_crosswalk.py && uv run black --check scripts/build_understat_crosswalk.py`
Expected: clean.

```bash
git add model/scripts/build_understat_crosswalk.py
git commit -m "feat(ingest): Understat crosswalk builder"
```

---

## Phase 4 — Retarget ingest + backfill

### Task 5: Point `run_ingest_xg.py` at Understat

**Files:**
- Modify: `model/scripts/run_ingest_xg.py`

- [ ] **Step 1: Rewrite the ingest job to use Understat**

Replace the body of `model/scripts/run_ingest_xg.py` with:

```python
"""Ingest Understat xG -> match_xg (idempotent on match_id).

Run from model/:  uv run python scripts/run_ingest_xg.py [--seasons N] [competition_id ...]

For each Understat-covered league and season, fetch the league page, map titles via the verified
crosswalk, join to our FINISHED matches by team-pair + date (+/-1 day), and upsert match_xg
(source='understat'). Every unmapped/unmatched row is logged. Plain HTTP -> runs unattended in CI.
"""

from __future__ import annotations

import logging
import sys
from datetime import UTC, datetime
from pathlib import Path

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client, upsert
from pitchodds.ingest.crosswalk import load_crosswalk
from pitchodds.ingest.understat import UnderstatClient
from pitchodds.ingest.understat_leagues import UNDERSTAT_LEAGUES, season_start_year
from pitchodds.ingest.xg_join import OurMatch, join_xg

logger = logging.getLogger("pitchodds.ingest_xg")
_XREF = Path(__file__).resolve().parents[1] / "data" / "xg_team_xref.csv"
_CACHE = Path(__file__).resolve().parents[1] / ".understat_cache"


def _our_matches(db: Client, competition_id: int) -> list[OurMatch]:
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
    comp_ids = [int(a) for a in args] or list(UNDERSTAT_LEAGUES)

    xref = load_crosswalk(_XREF)
    db = make_client(Settings.from_env())
    now = datetime.now(UTC)
    latest = season_start_year(year=now.year, month=now.month)
    with UnderstatClient(cache_dir=_CACHE) as us:
        for cid in comp_ids:
            if cid not in UNDERSTAT_LEAGUES:
                continue
            league = UNDERSTAT_LEAGUES[cid]
            ours = _our_matches(db, cid)
            rows: list[dict] = []
            unmatched_total = 0
            for year in range(latest - n_seasons + 1, latest + 1):
                xg_rows = us.league_season(league, year)
                matched, unmatched = join_xg(xg_rows, ours, xref, competition_id=cid)
                rows.extend(matched)
                unmatched_total += len(unmatched)
                if unmatched:
                    s = unmatched[0]["row"]
                    logger.warning(
                        "comp %d %d: %d unmatched (e.g. %s vs %s %s)",
                        cid, year, len(unmatched), s.home_team, s.away_team, s.date,
                    )
            n = upsert(db, "match_xg", rows, on_conflict="match_id")
            logger.info("comp %d (%s): upserted %d xG rows (%d unmatched)", cid, league, n, unmatched_total)


if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Lint, format, full suite (nothing should regress)**

Run: `uv run ruff check . && uv run black --check src tests scripts && uv run pytest -q`
Expected: clean; full suite green.

- [ ] **Step 3: Commit**

```bash
git add model/scripts/run_ingest_xg.py
git commit -m "feat(ingest): retarget run_ingest_xg to Understat (CI-automatable)"
```

### Task 6: Build the crosswalk, verify, backfill (LIVE — runs here over plain HTTP)

- [ ] **Step 1: Probe Understat reachability**

Run: `uv run python -c "from pitchodds.ingest.understat import UnderstatClient; print(len(UnderstatClient().league_season('EPL', 2024)), 'EPL 2024-25 matches')"`
Expected: a few hundred matches. If it errors with a 403/429/connection failure, Understat isn't reachable from this environment — STOP and report; the adapter + tests still stand and the backfill runs in CI.

- [ ] **Step 2: Build the crosswalk for all 5 leagues**

Run: `uv run python scripts/build_understat_crosswalk.py`
Then **verify** `model/data/xg_team_xref.csv`: every `score` should be high; inspect any `score < 0.85`
row by hand and fix its `football_data_id`. Surface the low-score rows for review before ingest.

- [ ] **Step 3: Backfill 3 seasons**

Run: `uv run python scripts/run_ingest_xg.py --seasons 3`
Expected: per league, `upserted N` ≫ `unmatched`. Spot-check a few `match_xg` rows against Understat.

- [ ] **Step 4: Commit the verified crosswalk**

```bash
git add model/data/xg_team_xref.csv
git commit -m "data: verified Understat team crosswalk (top-5 leagues)"
```

---

## Phase 5 — Run the gate + conditional wiring

### Task 7: Run the experiment, record the verdict

- [ ] **Step 1: Run the w-sweep (unchanged harness, now with Understat xG present)**

Run: `uv run python scripts/experiment_xg.py`
Expected: a per-competition table; the 5 Understat leagues can show `w>0` adoption, the rest stay `w=0`. Writes `model/data/xg_weights.json`.

- [ ] **Step 2: Record findings**

Paste the table into the xG design's §10 Findings (`docs/superpowers/specs/2026-06-24-xg-features-design.md`), state which leagues adopt `w>0`, and the ship-or-stop verdict.

- [ ] **Step 3: Commit**

```bash
git add model/data/xg_weights.json docs/superpowers/specs/2026-06-24-xg-features-design.md
git commit -m "feat(eval): Understat xG experiment results + per-competition weights"
```

### Task 8: Wire production + CI refresh (only if a league cleared)

Skip if §10 records a stop (no league cleared) — keep the apparatus, change nothing in production.

- [ ] **Step 1: Use the chosen `w` in `run_predict.py`**

In `model/scripts/run_predict.py`, load the weights and pick the fitter per competition. Add near the imports:

```python
import json
from pathlib import Path

from pitchodds.eval.runner import fetch_match_xg
from pitchodds.model.xg_blend import XgBlendModel

_XG_WEIGHTS = Path(__file__).resolve().parents[1] / "data" / "xg_weights.json"


def _xg_weight(competition_id: int) -> float:
    if not _XG_WEIGHTS.exists():
        return 0.0
    data = json.loads(_XG_WEIGHTS.read_text(encoding="utf-8"))
    return float(data.get(str(competition_id), 0.0))
```

In `predict_competition`, after building `finished` and before fitting, attach xG and choose the model:

```python
    w = _xg_weight(competition_id)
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

Replace the existing `results = [...]` / `model = DixonColesModel.fit(...)` block with the above, and use `model_version` (not the constant `MODEL_VERSION`) in the `model_runs` insert.

- [ ] **Step 2: Smoke-test one adopted league end to end**

Run: `uv run python scripts/run_predict.py <a-league-that-adopted-w>`
Expected: it fits and writes predictions; that competition's `model_runs.model_version` = `xg_blend_v1`.

- [ ] **Step 3: Add the weekly Understat refresh to CI**

In the GitHub Actions workflow that runs the daily/weekly jobs, add a step before predict:

```yaml
      - name: Refresh Understat xG (current season)
        run: cd model && uv run python scripts/run_ingest_xg.py --seasons 1
```

- [ ] **Step 4: Lint, format, full suite, commit**

Run: `uv run ruff check . && uv run black --check src tests scripts && uv run pytest -q`
Expected: clean; green.

```bash
git add model/scripts/run_predict.py .github
git commit -m "feat(predict): use Understat xG blend weight where it cleared the gate + weekly CI refresh"
```

---

## Self-Review notes (for the implementer)

- **Spec coverage:** §2 reuse → Tasks 1/3 (shared type, generic crosswalk); §4 adapter → Task 2; §5 crosswalk → Tasks 3-4; §6 ingest + automation → Tasks 5-6 + Task 8 Step 3; §7 gate → Task 7; §8 fallback → automatic (comps absent from `UNDERSTAT_LEAGUES` get no rows → `w=0`).
- **Gitignore:** add `.understat_cache/` to `model/.gitignore` (Task 6, alongside the existing `.fbref_cache/`).
- **Type consistency:** `XgRow` (xg_types) is produced by both `parse_match_log` (fbref) and `parse_dates_data` (understat) and consumed by `join_xg`; `OurMatch` is unchanged; `season_start_year` is shared by the builder and the ingest job.
- **Leak/idempotency:** unchanged — xG enters only via training `MatchResult`s through `walk_forward`; `match_xg` upsert keys on `match_id`.
- **Source consistency:** only Understat writes `match_xg` (source='understat'); FBref modules remain inert.
```
