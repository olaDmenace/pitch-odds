"""Dixon-Coles prediction model (HANDOVER.md §6)."""

from .dixon_coles import (
    DEFAULT_MAX_GOALS,
    DEFAULT_XI,
    MODEL_VERSION,
    DixonColesModel,
    MatchResult,
    Prediction,
    derive_markets,
    score_matrix,
    tau,
)

__all__ = [
    "DEFAULT_MAX_GOALS",
    "DEFAULT_XI",
    "MODEL_VERSION",
    "DixonColesModel",
    "MatchResult",
    "Prediction",
    "derive_markets",
    "score_matrix",
    "tau",
]
