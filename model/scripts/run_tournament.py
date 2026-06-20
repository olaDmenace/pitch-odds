"""Phase-3+ tournament entry point: simulate in-progress cup competitions.

Run from model/:  uv run python scripts/run_tournament.py

For each competition that (a) carries tournament structure (stage/group data) and (b) is
still in progress (has upcoming matches), fit the per-competition Dixon-Coles model with a
ridge penalty (cold-start regularisation) and run the Monte Carlo bracket simulator, writing
per-team advance/final/winner odds to tournament_sim. Reads/writes Supabase only.

These odds are the model's weakest output (sparse tournament history, neutral-venue knockout
approximations) and are presented as low-confidence in the UI — see model/.../tournament.py.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.model.dixon_coles import DixonColesModel, MatchResult
from pitchodds.model.tournament import simulate_tournament

logger = logging.getLogger("pitchodds.tournament")

N_SIMS = 20000
TOURNAMENT_L2 = 5.0  # cold-start shrinkage; data dominates as more matches finish
MIN_FINISHED = 12
UPCOMING = ("SCHEDULED", "TIMED")


def _parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _fetch_matches(db: Client, competition_id: int) -> list[dict]:
    return (
        db.table("matches")
        .select(
            "stage,group_name,status,home_team_id,away_team_id,home_goals,away_goals,utc_date"
        )
        .eq("competition_id", competition_id)
        .limit(1000)
        .execute()
        .data
    )


def simulate_competition(db: Client, competition_id: int) -> None:
    matches = _fetch_matches(db, competition_id)
    if not any(m.get("stage") for m in matches):
        return  # league competition, not a tournament
    if not any(m["status"] in UPCOMING for m in matches):
        logger.info(
            "Competition %d: no upcoming matches (not in progress) — skipping", competition_id
        )
        return

    finished = [
        MatchResult(
            m["home_team_id"],
            m["away_team_id"],
            m["home_goals"],
            m["away_goals"],
            _parse_dt(m["utc_date"]),
        )
        for m in matches
        if m["status"] == "FINISHED"
        and m["home_goals"] is not None
        and m["home_team_id"]
        and m["away_team_id"]
    ]
    if len(finished) < MIN_FINISHED:
        logger.warning(
            "Competition %d: only %d finished matches — too few to simulate",
            competition_id,
            len(finished),
        )
        return

    model = DixonColesModel.fit(finished, ref_date=datetime.now(UTC), l2=TOURNAMENT_L2)
    try:
        probs = simulate_tournament(matches, model, n_sims=N_SIMS)
    except ValueError as exc:
        logger.info(
            "Competition %d: not a group+knockout tournament (%s) — skipping", competition_id, exc
        )
        return

    db.table("tournament_sim").insert(
        {
            "competition_id": competition_id,
            "n_sims": N_SIMS,
            "probabilities": {str(tid): p for tid, p in probs.items()},
            "notes": f"dixon_coles l2={TOURNAMENT_L2}, fit on {len(finished)} finished matches",
        }
    ).execute()
    leader = max(probs.items(), key=lambda kv: kv[1]["p_winner"])
    logger.info(
        "Competition %d: simulated %d teams; top title odds %.1f%% (team %d)",
        competition_id,
        len(probs),
        leader[1]["p_winner"] * 100,
        leader[0],
    )


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    db = make_client(Settings.from_env())
    competition_ids = sorted(c["id"] for c in db.table("competitions").select("id").execute().data)
    for competition_id in competition_ids:
        simulate_competition(db, competition_id)


if __name__ == "__main__":
    main()
