"""Phase-0 ingestion entry point: football-data.org -> Supabase.

Run from model/:  uv run python scripts/run_ingest.py

Idempotent and throttled (>=6.5s between API calls, 429 backoff). Safe to re-run on a
schedule; finished results overwrite previously-scheduled nulls.
"""

from __future__ import annotations

import logging

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.ingest.client import FootballDataClient
from pitchodds.ingest.loaders import ingest_all


def main() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    settings = Settings.from_env()
    db = make_client(settings)
    with FootballDataClient(settings.football_data_api_key) as fd:
        ingest_all(fd, db)


if __name__ == "__main__":
    main()
