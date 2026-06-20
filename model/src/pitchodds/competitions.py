"""The 12 free football-data.org competitions (PRD §5).

Models are fit per competition; ingestion is scoped to exactly these codes. The numeric
ids are football-data.org's and double as our primary keys, but we drive ingestion by the
``code`` filter against ``GET /competitions`` so we never depend on a hardcoded id drifting.
"""

from __future__ import annotations

# football-data.org competition codes for the free tier.
FREE_COMPETITION_CODES: tuple[str, ...] = (
    "PL",  # Premier League (England)
    "PD",  # La Liga (Spain)
    "BL1",  # Bundesliga (Germany)
    "SA",  # Serie A (Italy)
    "FL1",  # Ligue 1 (France)
    "CL",  # UEFA Champions League
    "DED",  # Eredivisie (Netherlands)
    "PPL",  # Primeira Liga (Portugal)
    "ELC",  # Championship (England)
    "BSA",  # Brazilian Série A
    "WC",  # FIFA World Cup
    "EC",  # European Championship
)
