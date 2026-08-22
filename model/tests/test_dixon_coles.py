"""Dixon-Coles model: tau correction, score matrix, market derivation, and fit sanity."""

from __future__ import annotations

from datetime import UTC, datetime

import numpy as np

from pitchodds.model.dixon_coles import (
    DixonColesModel,
    MatchResult,
    derive_markets,
    score_matrix,
    tau,
)


def test_tau_special_cells():
    lam, mu, rho = 1.4, 1.1, -0.05
    assert tau(0, 0, lam, mu, rho) == 1.0 - lam * mu * rho
    assert tau(0, 1, lam, mu, rho) == 1.0 + lam * rho
    assert tau(1, 0, lam, mu, rho) == 1.0 + mu * rho
    assert tau(1, 1, lam, mu, rho) == 1.0 - rho
    # Any cell outside the 2x2 low-score corner is untouched.
    assert tau(2, 3, lam, mu, rho) == 1.0
    assert tau(0, 2, lam, mu, rho) == 1.0


def test_score_matrix_normalises_to_one():
    for lam, mu, rho in [(1.5, 1.1, -0.05), (0.8, 2.3, 0.03), (2.0, 2.0, -0.1)]:
        m = score_matrix(lam, mu, rho, max_goals=10)
        assert m.shape == (11, 11)
        assert np.all(m >= 0.0)
        assert abs(m.sum() - 1.0) < 1e-9


def test_score_matrix_stays_valid_for_extreme_params():
    # Large lambda with a sizeable negative rho can push a tau cell negative; the floor
    # must keep the result a valid distribution.
    m = score_matrix(6.0, 0.2, -0.18, max_goals=10)
    assert np.all(m >= 0.0)
    assert abs(m.sum() - 1.0) < 1e-9


def test_markets_are_consistent_partitions():
    m = score_matrix(1.6, 1.2, -0.05, max_goals=10)
    mk = derive_markets(m)
    # 1X2 partitions the matrix.
    assert abs(mk["p_home"] + mk["p_draw"] + mk["p_away"] - 1.0) < 1e-9
    # Over/Under and BTTS are complementary pairs.
    assert abs(mk["p_over_25"] + mk["p_under_25"] - 1.0) < 1e-12
    assert abs(mk["p_btts_yes"] + mk["p_btts_no"] - 1.0) < 1e-12
    # top_scores sorted descending, probabilities valid.
    probs = [s["prob"] for s in mk["top_scores"]]
    assert probs == sorted(probs, reverse=True)
    assert len(mk["top_scores"]) == 5


def test_over_25_matches_explicit_cell_sum():
    m = score_matrix(1.7, 1.3, -0.04, max_goals=10)
    explicit = sum(m[x, y] for x in range(11) for y in range(11) if x + y >= 3)
    assert abs(derive_markets(m)["p_over_25"] - explicit) < 1e-12


def _synthetic_league() -> list[MatchResult]:
    """STRONG beats WEAK home and away, repeatedly. Includes a mid team for identifiability."""
    d = datetime(2026, 1, 1, tzinfo=UTC)
    STRONG, MID, WEAK = 1, 2, 3
    games = []
    for _ in range(12):
        games += [
            MatchResult(STRONG, WEAK, 3, 0, d),
            MatchResult(WEAK, STRONG, 0, 2, d),
            MatchResult(STRONG, MID, 2, 1, d),
            MatchResult(MID, STRONG, 1, 2, d),
            MatchResult(MID, WEAK, 2, 0, d),
            MatchResult(WEAK, MID, 1, 1, d),
        ]
    return games


def test_fit_recovers_team_ordering_and_home_edge():
    model = DixonColesModel.fit(_synthetic_league(), ref_date=datetime(2026, 1, 2, tzinfo=UTC))
    # Attack strength ordering reflects the data.
    assert model.attack[1] > model.attack[2] > model.attack[3]
    # Home advantage is positive (home teams outscored away across the set).
    assert model.home_adv > 0
    # A strong home side is favoured over a weak away side.
    mk = model.predict(1, 3).markets
    assert mk["p_home"] > mk["p_away"]


def test_neutral_venue_drops_home_advantage():
    model = DixonColesModel.fit(_synthetic_league(), ref_date=datetime(2026, 1, 2, tzinfo=UTC))
    assert model.home_adv > 0
    lam_home, mu_home = model.lambdas(1, 3)
    lam_neutral, mu_neutral = model.lambdas(1, 3, neutral=True)
    # Dropping the home boost lowers the home scoring rate; the away rate is unchanged.
    assert lam_neutral < lam_home
    assert mu_neutral == mu_home
    # With no venue effect the matchup is symmetric: (A vs B) mirrors (B vs A).
    lam_ba, mu_ba = model.lambdas(3, 1, neutral=True)
    assert abs(lam_neutral - mu_ba) < 1e-12
    assert abs(mu_neutral - lam_ba) < 1e-12
    # predict() threads the flag through to the matrix-derived markets.
    assert model.predict(1, 3, neutral=True).lambda_home < model.predict(1, 3).lambda_home


def test_l2_shrinks_attack_coefficients():
    league = _synthetic_league()
    ref = datetime(2026, 1, 2, tzinfo=UTC)
    plain = DixonColesModel.fit(league, ref_date=ref, l2=0.0)
    ridged = DixonColesModel.fit(league, ref_date=ref, l2=5.0)
    # The ridge penalty pulls the attack spread toward zero.
    assert max(abs(v) for v in ridged.attack.values()) < max(abs(v) for v in plain.attack.values())


def test_to_params_roundtrips_team_keys_as_strings():
    model = DixonColesModel.fit(_synthetic_league(), ref_date=datetime(2026, 1, 2, tzinfo=UTC))
    params = model.to_params()
    assert set(params["attack"].keys()) == {"1", "2", "3"}
    assert "home_adv" in params and "rho" in params and "xi" in params


def test_lambdas_clip_degenerate_params():
    # A degenerate fit sitting at the coefficient bounds must not blow lambda past the fit-time
    # clip: exp(3+3+2)≈2981 would zero every score-matrix cell and silently return the uniform
    # fallback dressed as a real prediction. predict() clips exactly as fit() does.
    model = DixonColesModel(
        team_ids=[1, 2],
        attack={1: 3.0, 2: -3.0},
        defense={1: 3.0, 2: 3.0},
        home_adv=2.0,
        rho=0.0,
        xi=0.0018,
    )
    lam, mu = model.lambdas(1, 2)
    assert lam <= np.exp(4.0) + 1e-9  # capped at the _LP_CLIP upper bound
    pred = model.predict(1, 2)
    # The matrix is a genuine (peaked) distribution, not the uniform 1/121 fallback.
    assert abs(pred.score_matrix.sum() - 1.0) < 1e-9
    assert pred.score_matrix.max() > 1.5 / pred.score_matrix.size


def test_newcomer_ridge_tames_one_match_teams():
    """A promoted club with a single lost opener must not get a degenerate attack rate.

    Reproduces 2026-08-16 (ADO Den Haag, n=1, lambda 0.007 -> '99% certain' markets): with
    newcomer_l2 the one-match team shrinks toward the league average, while established
    teams' parameters barely move.
    """
    rng = np.random.default_rng(7)
    ref = datetime(2026, 8, 16, tzinfo=UTC)
    teams = list(range(10, 20))
    matches = []
    # Two seasons of round-robin-ish history for the established ten.
    for rnd in range(18):
        d = datetime(2025, 1, 1, tzinfo=UTC).replace(month=1 + rnd % 12)
        for i in range(0, 10, 2):
            h, a = teams[(i + rnd) % 10], teams[(i + rnd + 1) % 10]
            matches.append(MatchResult(h, a, int(rng.poisson(1.4)), int(rng.poisson(1.1)), d))
    # The newcomer: one match, lost 0-3.
    NEWCOMER = 99
    matches.append(MatchResult(NEWCOMER, teams[0], 0, 3, datetime(2026, 8, 9, tzinfo=UTC)))

    plain = DixonColesModel.fit(matches, ref_date=ref)
    guarded = DixonColesModel.fit(matches, ref_date=ref, newcomer_l2=5.0)

    # Plain MLE drives the newcomer to an absurd extreme; the guard keeps it sane.
    lam_plain, _ = plain.lambdas(NEWCOMER, teams[1])
    lam_guarded, _ = guarded.lambdas(NEWCOMER, teams[1])
    assert lam_plain < 0.25  # the pathology this guards against
    assert lam_guarded > 0.5  # near league average, not zero
    assert abs(guarded.attack[NEWCOMER]) < 1.0

    # Established teams are essentially untouched by the guard. (Compare predictions, not
    # raw coefficients: attack is sum-zero centred, so fixing the newcomer's extreme shifts
    # everyone's absolute value by the recentring — relative strengths are what matter.)
    lam_p, mu_p = plain.lambdas(teams[2], teams[3])
    lam_g, mu_g = guarded.lambdas(teams[2], teams[3])
    assert abs(lam_p - lam_g) < 0.2
    assert abs(mu_p - mu_g) < 0.2


def test_debut_team_predicts_as_league_average():
    """A team with NO history in the competition must predict (league-average newcomer),
    not be skippable-only. Reproduces 2026-08-22: Hull City (0 PL matches) vs Man United
    had no prediction and was invisible across the product."""
    rng = np.random.default_rng(3)
    ref = datetime(2026, 8, 22, tzinfo=UTC)
    teams = list(range(30, 40))
    matches = []
    for rnd in range(18):
        d = datetime(2025, 2, 1, tzinfo=UTC).replace(month=1 + rnd % 12)
        for i in range(0, 10, 2):
            h, a = teams[(i + rnd) % 10], teams[(i + rnd + 1) % 10]
            matches.append(MatchResult(h, a, int(rng.poisson(1.4)), int(rng.poisson(1.1)), d))
    model = DixonColesModel.fit(matches, ref_date=ref, newcomer_l2=5.0)

    DEBUT = 999
    assert not model.knows_team(DEBUT)
    lam, mu = model.lambdas(teams[0], DEBUT)
    assert 0.4 < lam < 3.5 and 0.4 < mu < 3.5  # league-plausible, not degenerate
    pred = model.predict(DEBUT, teams[0])
    mk = pred.markets
    top = max(mk["p_home"], mk["p_draw"], mk["p_away"])
    assert top < 0.75  # a debut team never produces a near-certain call
