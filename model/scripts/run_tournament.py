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
from pathlib import Path

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.model.brackets import BracketTemplate, get_template, project_bracket
from pitchodds.model.dixon_coles import DixonColesModel, MatchResult
from pitchodds.model.national_prior import (
    PRIOR_L2,
    build_prior,
    goal_baseline,
    load_ratings,
)
from pitchodds.model.tournament import TournamentShape, simulate_tournament, tournament_shape

logger = logging.getLogger("pitchodds.tournament")

N_SIMS = 20000
TOURNAMENT_L2 = 5.0  # cold-start shrinkage; data dominates as more matches finish
MIN_FINISHED = 12
UPCOMING = ("SCHEDULED", "TIMED")

# External national-team strength prior (World Football Elo) so cup title odds reflect real squad
# strength, not a couple of sparse group games — same file and prior the per-match predictor uses.
_RATINGS = load_ratings(Path(__file__).resolve().parents[1] / "data" / "national_ratings.csv")


def _parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _fetch_matches(db: Client, competition_id: int) -> list[dict]:
    return (
        db.table("matches")
        .select("stage,group_name,status,home_team_id,away_team_id,home_goals,away_goals,utc_date")
        .eq("competition_id", competition_id)
        .limit(1000)
        .execute()
        .data
    )


def _bracket_payload(
    template: BracketTemplate,
    probs: dict[int, dict[str, float]],
    shape: TournamentShape,
) -> dict:
    """Resolve the template to the projected first-round bracket for the UI to render."""
    ties = project_bracket(template, probs, shape.group_members, shape.thirds_needed)
    return {
        "draw_mode": "template",
        "competition_code": template.competition_code,
        "ties": [
            {
                "a": {"label": a.label, "team_id": a.team_id},
                "b": {"label": b.label, "team_id": b.team_id},
            }
            for a, b in ties
        ],
    }


def simulate_competition(db: Client, competition_id: int, code: str | None) -> None:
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

    shape = tournament_shape(matches)
    template = (
        get_template(
            code,
            n_groups=shape.n_groups,
            knockout_slots=shape.knockout_slots,
            thirds_needed=shape.thirds_needed,
        )
        if shape
        else None
    )

    team_ids = sorted({m.home_team_id for m in finished} | {m.away_team_id for m in finished})
    prior = build_prior(_RATINGS, team_ids)
    l2 = PRIOR_L2 if prior else TOURNAMENT_L2
    # Neutral venue throughout: fit no home advantage, and anchor the goal level to the real
    # scoring rate (matches run_predict, so the bracket odds and the per-match pages agree).
    baseline = goal_baseline(finished)
    model = DixonColesModel.fit(
        finished,
        ref_date=datetime.now(UTC),
        l2=l2,
        prior=prior or None,
        neutral=True,
        baseline=baseline,
    )
    try:
        probs = simulate_tournament(matches, model, n_sims=N_SIMS, template=template)
    except ValueError as exc:
        logger.info(
            "Competition %d: not a group+knockout tournament (%s) — skipping", competition_id, exc
        )
        return

    draw_mode = "template" if template else "random"
    bracket = _bracket_payload(template, probs, shape) if template and shape else None
    inserted = (
        db.table("tournament_sim")
        .insert(
            {
                "competition_id": competition_id,
                "n_sims": N_SIMS,
                "probabilities": {str(tid): p for tid, p in probs.items()},
                "bracket": bracket,
                "notes": (
                    f"dixon_coles l2={l2}, elo_prior={'yes' if prior else 'no'}, "
                    f"fit on {len(finished)} finished matches, draw={draw_mode}"
                ),
            }
        )
        .execute()
        .data[0]
    )
    # Only the latest sim is ever read; prune superseded rows AFTER the new one lands (so a
    # reader never sees an empty table) to stop the daily runs accumulating stale rows forever.
    db.table("tournament_sim").delete().eq("competition_id", competition_id).lt(
        "id", inserted["id"]
    ).execute()
    leader = max(probs.items(), key=lambda kv: kv[1]["p_winner"])
    logger.info(
        "Competition %d: simulated %d teams (draw=%s); top title odds %.1f%% (team %d)",
        competition_id,
        len(probs),
        draw_mode,
        leader[1]["p_winner"] * 100,
        leader[0],
    )


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    db = make_client(Settings.from_env())
    comps = db.table("competitions").select("id, code").execute().data
    for comp in sorted(comps, key=lambda c: c["id"]):
        simulate_competition(db, comp["id"], comp.get("code"))


if __name__ == "__main__":
    main()
