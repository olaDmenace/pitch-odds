"""Fuzzy crosswalk proposal + CSV load/round-trip."""

from __future__ import annotations

from pitchodds.ingest.crosswalk import load_crosswalk, normalise, propose_crosswalk


def test_normalise_strips_accents_case_and_suffixes():
    assert normalise("Atlético Madrid") == "atletico madrid"
    assert normalise("Wolverhampton Wanderers FC") == "wolverhampton wanderers"


def test_propose_matches_obvious_names():
    teams = {65: "Manchester City", 57: "Arsenal", 86: "Real Madrid"}
    fbref = ["Manchester City", "Arsenal FC", "Real Madrid"]
    proposed = propose_crosswalk(fbref, teams, competition_id=2021)
    by_fbref = {p.fbref_name: p.football_data_id for p in proposed}
    assert by_fbref == {"Manchester City": 65, "Arsenal FC": 57, "Real Madrid": 86}
    assert all(p.score >= 0.6 for p in proposed)


def test_load_crosswalk_round_trips(tmp_path):
    csv = tmp_path / "xref.csv"
    csv.write_text(
        "football_data_id,source_name,competition_id\n"
        "65,Manchester City,2021\n57,Arsenal FC,2021\n",
        encoding="utf-8",
    )
    xref = load_crosswalk(csv)
    assert xref[(2021, "Manchester City")] == 65
    assert xref[(2021, "Arsenal FC")] == 57
