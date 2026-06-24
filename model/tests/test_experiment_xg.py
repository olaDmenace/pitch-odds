"""The §6 per-competition decision rule (pure)."""

from __future__ import annotations

from pitchodds.eval.xg_decision import ArmResult, choose_weight


def _arm(w, rps, bo, bb):
    return ArmResult(w=w, rps=rps, brier_over25=bo, brier_btts=bb)


def test_picks_best_w_when_it_beats_control_and_does_not_worsen_totals():
    control = _arm(0.0, 0.200, 0.20, 0.24)
    arms = [control, _arm(0.25, 0.1985, 0.20, 0.24), _arm(0.5, 0.197, 0.2004, 0.2403)]
    chosen, _ = choose_weight(control, arms)
    assert chosen == 0.5  # 0.003 RPS gain, totals within +0.0005


def test_keeps_control_when_rps_gain_below_margin():
    control = _arm(0.0, 0.200, 0.20, 0.24)
    arms = [control, _arm(0.5, 0.1995, 0.20, 0.24)]  # only 0.0005 < 0.001
    chosen, _ = choose_weight(control, arms)
    assert chosen == 0.0


def test_rejects_w_that_worsens_totals_even_if_rps_improves():
    control = _arm(0.0, 0.200, 0.20, 0.24)
    arms = [control, _arm(0.5, 0.190, 0.2010, 0.24)]  # +0.001 O/U Brier > +0.0005 tol
    chosen, _ = choose_weight(control, arms)
    assert chosen == 0.0
