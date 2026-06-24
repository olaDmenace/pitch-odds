"""FBref Scores & Fixtures path templates per football-data.org competition id.

``{season}`` is FBref's season label, e.g. '2024-2025' (single-year tournaments use the start year,
e.g. '2024'). Long-tail competitions without FBref xG are simply absent -- those fall back to goals.

CAUTION: each ``(fbref_comp_id, slug)`` must be verified against FBref before backfilling that
competition -- a wrong id silently scrapes the wrong league. The unmatched-row log in the ingest job
and the ``w=0`` nested control are the safety nets.
"""

from __future__ import annotations

# football_data_competition_id -> (fbref_comp_id, slug)
FBREF_COMPS: dict[int, tuple[int, str]] = {
    2021: (9, "Premier-League"),  # PL
    2014: (12, "La-Liga"),  # PD
    2002: (20, "Bundesliga"),  # BL1
    2019: (11, "Serie-A"),  # SA
    2015: (13, "Ligue-1"),  # FL1
    2001: (8, "Champions-League"),  # CL
    2003: (23, "Eredivisie"),  # DED
    2017: (32, "Primeira-Liga"),  # PPL
    2016: (10, "Championship"),  # ELC
    2013: (24, "Serie-A"),  # BSA (Brazil) -- same 'Serie-A' slug as Italy; id 24 disambiguates
    # 2000 (WC) / 2018 (EC): add FBref international comp ids if/when backfilling those.
}

# Competitions whose season is a single calendar year on FBref (label 'YYYY', e.g. Brazil '2025'),
# as opposed to the cross-year European format 'YYYY-YYYY'. World Cup / Euros would also go here.
SINGLE_YEAR_COMPS: set[int] = {2013}


def match_log_path(fbref_comp_id: int, slug: str, season: str) -> str:
    """e.g. /en/comps/9/2024-2025/schedule/2024-2025-Premier-League-Scores-and-Fixtures"""
    return f"/en/comps/{fbref_comp_id}/{season}/schedule/{season}-{slug}-Scores-and-Fixtures"


def recent_seasons(competition_id: int, n: int, *, year: int, month: int) -> list[str]:
    """The ``n`` most recent FBref season labels for a competition, oldest first.

    Cross-year leagues (Aug-May) use 'YYYY-YYYY' anchored on the season started by ``month``;
    single-year competitions (Brazil) use the calendar year 'YYYY'.
    """
    if competition_id in SINGLE_YEAR_COMPS:
        return [str(y) for y in range(year - n + 1, year + 1)]
    start = year if month >= 8 else year - 1
    return [f"{y}-{y + 1}" for y in range(start - n + 1, start + 1)]
