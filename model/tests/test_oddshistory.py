"""Historical odds crosswalk: name normalization, resolution, season join."""

from __future__ import annotations

from pitchodds.ingest.oddshistory import (
    NameResolver,
    crosswalk_season,
    crosswalk_xg,
    normalize,
    season_code,
)


def test_season_code():
    assert season_code(2024) == "2425"
    assert season_code(2025) == "2526"
    assert season_code(1999) == "9900"


def test_normalize_strips_noise():
    assert normalize("Manchester United FC") == "manchester united"
    assert normalize("Nott'm Forest") == "nottm forest"
    assert normalize("Atlético Madrid") == "atletico madrid"
    assert normalize("1. FC Köln") == "koln"


ROSTER = {
    66: ["Manchester United FC", "Man United", "MUN"],
    65: ["Manchester City FC", "Man City", "MCI"],
    351: ["Nottingham Forest FC", "Nottingham", "NOT"],
    563: ["West Ham United FC", "West Ham", "WHU"],
}


def test_resolver_exact_alias_and_fuzzy():
    r = NameResolver(ROSTER)
    assert r.resolve("Man United") == 66  # alias -> exact
    assert r.resolve("Man City") == 65
    assert r.resolve("Nott'm Forest") == 351  # alias -> containment
    assert r.resolve("West Ham") == 563  # exact short name
    assert r.resolve("Real Madrid") is None  # not in this roster


CSV = (
    "Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,B365H,B365D,B365A,PSH,PSD,PSA,"
    "B365>2.5,B365<2.5,P>2.5,P<2.5\n"
    "E0,15/08/2025,20:00,Man United,Man City,1,2,2.5,3.4,2.8,2.55,3.45,2.85,1.9,1.9,1.92,1.94\n"
    "E0,16/08/2025,15:00,West Ham,Nott'm Forest,0,0,2.2,3.3,3.4,2.25,3.35,3.45,2.0,1.8,2.02,1.84\n"
)

MATCHES = [
    {"id": 9001, "home_team_id": 66, "away_team_id": 65, "utc_date": "2025-08-15T19:00:00+00:00"},
    {"id": 9002, "home_team_id": 563, "away_team_id": 351, "utc_date": "2025-08-16T14:00:00+00:00"},
]


def test_crosswalk_season_joins_and_extracts_both_books():
    rows, resolved, total = crosswalk_season(CSV, MATCHES, ROSTER)
    assert total == 2 and resolved == 2
    by = {(r.match_id, r.bookmaker): r for r in rows}
    assert by[(9001, "B365")].h == 2.5 and by[(9001, "B365")].over == 1.9
    assert by[(9001, "PS")].a == 2.85 and by[(9001, "PS")].under == 1.94
    assert by[(9002, "B365")].d == 3.3


def test_crosswalk_tolerates_unknown_and_missing():
    csv_bad = CSV + "E0,17/08/2025,15:00,Ghost Town,Man City,1,1,2.0,3.0,4.0,,,,,,,\n"
    rows, resolved, total = crosswalk_season(csv_bad, MATCHES, ROSTER)
    assert total == 3 and resolved == 2  # ghost row dropped, real rows unaffected


XG_MATCHES = [
    {"id": 1, "home_team_id": 66, "away_team_id": 65, "utc_date": "2026-11-01T15:00:00Z"},
    {"id": 2, "home_team_id": 351, "away_team_id": 563, "utc_date": "2026-11-02T15:00:00Z"},
    {"id": 3, "home_team_id": 65, "away_team_id": 563, "utc_date": "2026-11-08T15:00:00Z"},
]


def test_crosswalk_xg_reads_the_xg_columns_and_skips_blanks():
    text = (
        "Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,HxG,AxG\n"
        "E0,01/11/2026,Man United,Man City,1,2,0.84,2.10\n"
        "E0,02/11/2026,Nott'm Forest,West Ham,0,0,,1.20\n"  # blank xG: skipped, not guessed
        "E0,08/11/2026,Man City,West Ham,3,0,2.55,0.31\n"
        "E0,09/11/2026,Real Madrid,West Ham,1,0,1.00,1.00\n"  # not our team
    )
    rows, resolved, total = crosswalk_xg(text, XG_MATCHES, ROSTER)
    assert (resolved, total) == (3, 4)
    assert [(r.match_id, r.xg_home, r.xg_away) for r in rows] == [(1, 0.84, 2.10), (3, 2.55, 0.31)]


def test_crosswalk_xg_is_empty_for_seasons_without_xg_columns():
    text = "Div,Date,HomeTeam,AwayTeam,FTHG,FTAG\nE0,01/11/2026,Man United,Man City,1,2\n"
    rows, resolved, total = crosswalk_xg(text, XG_MATCHES, ROSTER)
    assert rows == [] and (resolved, total) == (1, 1)
