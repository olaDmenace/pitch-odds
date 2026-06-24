"""Pre-registered §6 decision rule for the xG experiment (pure, unit-tested).

Adopt the best w>0 for a competition only if it improves 1X2 RPS over the w=0 control by at least
RPS_MARGIN AND does not worsen the O/U 2.5 or BTTS Brier by more than BRIER_TOL each. Otherwise keep
the control (w=0).
"""

from __future__ import annotations

from dataclasses import dataclass

RPS_MARGIN = 0.001
BRIER_TOL = 0.0005


@dataclass(frozen=True)
class ArmResult:
    w: float
    rps: float
    brier_over25: float
    brier_btts: float


def choose_weight(control: ArmResult, arms: list[ArmResult]) -> tuple[float, ArmResult]:
    """Return (chosen_w, chosen_arm). Falls back to the control when no arm clears the rule."""
    eligible = [
        a
        for a in arms
        if a.w > 0.0
        and (control.rps - a.rps) >= RPS_MARGIN
        and (a.brier_over25 - control.brier_over25) <= BRIER_TOL
        and (a.brier_btts - control.brier_btts) <= BRIER_TOL
    ]
    if not eligible:
        return control.w, control
    best = min(eligible, key=lambda a: a.rps)  # lowest RPS among those that clear
    return best.w, best
