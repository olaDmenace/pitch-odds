"""Reading Expo's answer to a push send.

Expo replies 200 to a batch even when individual messages were refused, and says why per
message in a "ticket". Counting the batch as sent hid every such refusal (Android delivery
failing for want of Firebase credentials looked identical to success), so the sender reads
the tickets: how many were accepted, which errors came back, and which device tokens are dead.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

# Expo's code for a token whose app was uninstalled or whose permission is gone for good.
DEAD_TOKEN = "DeviceNotRegistered"


@dataclass
class TicketSummary:
    accepted: int = 0
    errors: Counter[str] = field(default_factory=Counter)
    dead_tokens: list[str] = field(default_factory=list)


def summarise_tickets(tokens: list[str], tickets: list[dict]) -> TicketSummary:
    """Pair each ticket with the token it answers (Expo keeps the order of the request).

    A reply shorter than the request counts the unanswered messages as errors, so a
    truncated answer is never read as a clean send.
    """
    out = TicketSummary()
    for i, token in enumerate(tokens):
        ticket = tickets[i] if i < len(tickets) else None
        if not isinstance(ticket, dict):
            out.errors["no ticket"] += 1
            continue
        if ticket.get("status") == "ok":
            out.accepted += 1
            continue
        details = ticket.get("details")
        code = (details.get("error") if isinstance(details, dict) else None) or "unknown"
        message = str(ticket.get("message") or "")[:120]
        out.errors[f"{code}: {message}" if message else code] += 1
        if code == DEAD_TOKEN:
            out.dead_tokens.append(token)
    return out
