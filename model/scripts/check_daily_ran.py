"""Did the daily pipeline run today? Prints the number of predictions written since
00:00 UTC — 0 means the daily predict never fired (GitHub cron skip) and the refresh
job's self-heal step should dispatch the full pipeline.

Run from model/:  uv run python scripts/check_daily_ran.py
"""

from __future__ import annotations

from datetime import UTC, datetime

from pitchodds.config import Settings
from pitchodds.db import make_client


def main() -> None:
    db = make_client(Settings.from_env())
    midnight = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    rows = (
        db.table("predictions")
        .select("id")
        .gte("created_at", midnight.isoformat())
        .limit(1)
        .execute()
        .data
    )
    print(len(rows))


if __name__ == "__main__":
    main()
