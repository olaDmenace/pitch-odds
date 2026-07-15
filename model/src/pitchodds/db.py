"""Supabase access for the Python jobs.

Thin wrapper over the official ``supabase`` client. Writes go through ``upsert`` keyed on
football-data.org ids (the primary key of every ingested table), which makes re-running
ingestion idempotent: a SCHEDULED match later re-ingested as FINISHED overwrites its goal
columns in place rather than inserting a duplicate (HANDOVER.md §5, §11).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from supabase import Client, create_client

from .config import Settings


def make_client(settings: Settings) -> Client:
    """Create a Supabase client authenticated with the service-role key."""
    return create_client(settings.supabase_url, settings.supabase_service_role_key)


def upsert(
    client: Client, table: str, rows: Sequence[dict[str, Any]], *, on_conflict: str = "id"
) -> int:
    """Upsert ``rows`` into ``table``, conflicting on ``on_conflict`` (default the ``id`` PK).

    No-ops on an empty batch. Returns the number of rows sent.
    """
    if not rows:
        return 0
    # returning="minimal": don't echo the written rows back — pure egress waste on batch jobs.
    client.table(table).upsert(list(rows), on_conflict=on_conflict, returning="minimal").execute()
    return len(rows)
