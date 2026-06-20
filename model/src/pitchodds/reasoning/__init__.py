"""Claude reasoning layer: explains the model's numbers, never invents them (HANDOVER §8)."""

from .explain import MODEL, FixtureFacts, build_user_prompt, explain

__all__ = ["MODEL", "FixtureFacts", "build_user_prompt", "explain"]
