"""Environment-backed settings for the Python jobs.

Reads from the process environment (and a local .env in development via python-dotenv).
The jobs use the Supabase *service-role* key, which bypasses RLS — never expose it to the
browser. See HANDOVER.md §3.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from dotenv import load_dotenv

load_dotenv()  # no-op in production where real env vars are already set


class MissingEnv(RuntimeError):
    """Raised when a required environment variable is absent."""


def _require(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise MissingEnv(
            f"Required environment variable {name!r} is not set. "
            f"Copy .env.example to .env and fill it in."
        )
    return value


@dataclass(frozen=True)
class Settings:
    football_data_api_key: str
    supabase_url: str
    supabase_service_role_key: str

    @classmethod
    def from_env(cls) -> Settings:
        return cls(
            football_data_api_key=_require("FOOTBALL_DATA_API_KEY"),
            supabase_url=_require("SUPABASE_URL"),
            supabase_service_role_key=_require("SUPABASE_SERVICE_ROLE_KEY"),
        )
