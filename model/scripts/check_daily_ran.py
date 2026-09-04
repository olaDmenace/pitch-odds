"""Did the daily pipeline run today? Prints 1 if it did, 0 if it didn't — 0 tells the
refresh job's self-heal step to dispatch the full pipeline (GitHub's cron skips runs).

Asks `model_runs`, not `predictions`. `predictions` is ~190k wide rows with no index on
created_at, and on 2026-09-04 that query started hitting Postgres' statement timeout: the
traceback went to stderr, the workflow's `ran=$(... | tail -1)` captured an empty string,
`[ "" = "0" ]` was false, and the self-heal announced "Daily run already happened today"
while the daily run had in fact been skipped. A whole day lost no slips *because* the
safety net failed open. `model_runs` is ~1k narrow rows and answers instantly.

FAIL CLOSED: any error prints 0, so a broken check causes a redundant (idempotent) pipeline
run rather than a silent skip. That can't loop — the dispatched run writes a model_run, so
the next check returns 1.

Run from model/:  uv run python scripts/check_daily_ran.py
"""

from __future__ import annotations

import sys
from datetime import UTC, datetime

from pitchodds.config import Settings
from pitchodds.db import make_client


def main() -> None:
    try:
        db = make_client(Settings.from_env())
        midnight = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
        rows = (
            db.table("model_runs")
            .select("id")
            .gte("run_at", midnight.isoformat())
            .limit(1)
            .execute()
            .data
        )
        print(1 if rows else 0)
    except Exception as exc:  # noqa: BLE001 — never let the safety net fail open
        print(
            f"check_daily_ran failed ({exc!r}) — assuming the daily run was MISSED",
            file=sys.stderr,
        )
        print(0)


if __name__ == "__main__":
    main()
