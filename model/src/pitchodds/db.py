"""Supabase access for the Python jobs.

Thin wrapper over the official ``supabase`` client. Writes go through ``upsert`` keyed on
football-data.org ids (the primary key of every ingested table), which makes re-running
ingestion idempotent: a SCHEDULED match later re-ingested as FINISHED overwrites its goal
columns in place rather than inserting a duplicate (HANDOVER.md §5, §11).
"""

from __future__ import annotations

import logging
import time
from collections.abc import Sequence
from typing import Any

import httpx
from supabase import Client, create_client

from .config import Settings

logger = logging.getLogger("pitchodds.db")

# Transient transport failures (observed 2026-08-10: HTTP/2 "Server disconnected" mid-upload
# killed a whole ingest run). Upserts are idempotent by design, so retrying is always safe.
_RETRIES = 3
_BACKOFF_S = 2.0


def make_client(settings: Settings) -> Client:
    """Create a Supabase client authenticated with the service-role key."""
    return create_client(settings.supabase_url, settings.supabase_service_role_key)


def upsert(
    client: Client, table: str, rows: Sequence[dict[str, Any]], *, on_conflict: str = "id"
) -> int:
    """Upsert ``rows`` into ``table``, conflicting on ``on_conflict`` (default the ``id`` PK).

    No-ops on an empty batch. Returns the number of rows sent. Retries transient transport
    errors with backoff — safe because every upsert here is idempotent (keyed on stable ids).
    """
    if not rows:
        return 0
    for attempt in range(_RETRIES):
        try:
            # returning="minimal": don't echo written rows back — pure egress waste on batch jobs.
            client.table(table).upsert(
                list(rows), on_conflict=on_conflict, returning="minimal"
            ).execute()
            return len(rows)
        except httpx.HTTPError as exc:
            if attempt == _RETRIES - 1:
                raise
            wait = _BACKOFF_S * (attempt + 1)
            logger.warning(
                "upsert %s: transient %s (attempt %d/%d) — retrying in %.0fs",
                table,
                type(exc).__name__,
                attempt + 1,
                _RETRIES,
                wait,
            )
            time.sleep(wait)
    return len(rows)  # unreachable; keeps type-checkers content
