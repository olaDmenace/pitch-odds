"""Daily subscription reconciliation against the Flutterwave transactions API.

Run from model/:  uv run python scripts/reconcile_subscriptions.py

PitchOdds deliberately does NOT own the Flutterwave account's single webhook URL (a sibling
project does). First activations happen instantly on the checkout redirect (server-verified);
this job covers everything else: renewals (auto-charges with nobody at a browser), missed
redirects, and lapses. For each subscription nearing/just past its period end, list the
customer's recent successful transactions and extend the period if a genuine renewal charge
(NGN, >= plan price, our 'po-' tx_ref or our payment plan) exists; mark past_due after a
3-day grace, cancelled after 14. No-ops politely when FLUTTERWAVE_SECRET_KEY is unset.
"""

from __future__ import annotations

import logging
import os
from datetime import UTC, datetime, timedelta

import httpx

from pitchodds.config import Settings
from pitchodds.db import make_client

logger = logging.getLogger("pitchodds.reconcile")
BASE = "https://api.flutterwave.com/v3"
SITE = os.getenv("SITE_URL", "https://pitch-odds.vercel.app")


def _send_email(to: str | None, subject: str, body_html: str) -> None:
    """Lifecycle emails via any SMTP relay (SMTP_* env vars, same contract as the web side).
    Dormant until SMTP_HOST exists; never blocks billing."""
    host = os.getenv("SMTP_HOST", "").strip()
    if not host or not to:
        return
    import smtplib
    from email.mime.text import MIMEText

    html = body_html + (
        '<p style="font-size:11px;color:#9a9a93">Calibrated probabilities, '
        f'never betting advice. <a href="{SITE}/account">Manage account</a></p>'
    )
    msg = MIMEText(html, "html", "utf-8")
    msg["Subject"] = subject
    msg["From"] = os.getenv("EMAIL_FROM", "PitchOdds <hello@pitchodds.app>")
    msg["To"] = to
    try:
        port = int(os.getenv("SMTP_PORT", "587"))
        with smtplib.SMTP(host, port, timeout=15) as smtp:
            smtp.starttls()
            smtp.login(os.getenv("SMTP_USER", "").strip(), os.getenv("SMTP_PASS", "").strip())
            smtp.send_message(msg)
    except (smtplib.SMTPException, OSError):
        logger.warning("lifecycle email failed for %s", to)


def _tx_ok(tx: dict, price: int, flw_plan: str | None) -> bool:
    ours = str(tx.get("tx_ref", "")).startswith("po-") or (
        flw_plan and str(tx.get("payment_plan", "")) == flw_plan
    )
    return bool(
        ours
        and tx.get("status") == "successful"
        and tx.get("currency") == "NGN"
        and float(tx.get("amount", 0)) >= price * 0.99
    )


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    key = os.getenv("FLUTTERWAVE_SECRET_KEY", "").strip()
    if not key:
        logger.info("FLUTTERWAVE_SECRET_KEY not set — reconciliation skipped.")
        return
    db = make_client(Settings.from_env())
    now = datetime.now(UTC)
    horizon = (now + timedelta(days=3)).isoformat()

    plan = (
        db.table("plans").select("price_ngn, flw_plan_id").eq("id", "pro").single().execute().data
    )
    subs = (
        db.table("subscriptions")
        .select("id, profile_id, plan_id, status, current_period_end, flw_customer")
        .in_("status", ["active", "trialing", "past_due"])
        .lte("current_period_end", horizon)
        .execute()
        .data
    )
    logger.info("Reconciling %d subscriptions near/past period end", len(subs))

    renewed = lapsed = 0
    # Passes (season/weekend) are one-time purchases: no renewal hunt, no past-due emails —
    # they simply expire into 'cancelled' once their period lapses.
    for sub in [s for s in subs if s.get("plan_id") in ("season", "weekend")]:
        end = datetime.fromisoformat(str(sub["current_period_end"]).replace("Z", "+00:00"))
        if end < now:
            db.table("subscriptions").update(
                {"status": "cancelled", "updated_at": now.isoformat()}
            ).eq("id", sub["id"]).execute()
            lapsed += 1
    subs = [s for s in subs if s.get("plan_id") == "pro"]
    with httpx.Client(timeout=30.0, headers={"Authorization": f"Bearer {key}"}) as http:
        for sub in subs:
            email = sub.get("flw_customer")
            end = datetime.fromisoformat(str(sub["current_period_end"]).replace("Z", "+00:00"))
            charge_found = False
            if email:
                try:
                    resp = http.get(
                        f"{BASE}/transactions",
                        params={
                            "customer_email": email,
                            "from": (now - timedelta(days=35)).date().isoformat(),
                            "to": now.date().isoformat(),
                            "status": "successful",
                        },
                    )
                    txs = resp.json().get("data", []) if resp.status_code == 200 else []
                except httpx.HTTPError as exc:
                    logger.warning("sub %s: FLW list failed: %s", sub["id"], exc)
                    continue
                fresh = [
                    t
                    for t in txs
                    if _tx_ok(t, plan["price_ngn"], plan.get("flw_plan_id"))
                    and str(t.get("created_at", "")) > (end - timedelta(days=31)).isoformat()
                ]
                charge_found = bool(fresh)

            if charge_found:
                new_end = (max(end, now) + timedelta(days=32)).isoformat()
                db.table("subscriptions").update(
                    {
                        "status": "active",
                        "current_period_end": new_end,
                        "updated_at": now.isoformat(),
                    }
                ).eq("id", sub["id"]).execute()
                renewed += 1
            elif end < now - timedelta(days=14):
                db.table("subscriptions").update(
                    {"status": "cancelled", "updated_at": now.isoformat()}
                ).eq("id", sub["id"]).execute()
                lapsed += 1
                _send_email(
                    email,
                    "Your Pro membership has ended",
                    "<p>Your membership is now cancelled — no further charges. Everything free "
                    "stays free: predictions, explanations, and the public track record.</p>"
                    f'<p><a href="{SITE}/account">Rejoin Pro</a></p>',
                )
            elif end < now - timedelta(days=3) and sub["status"] != "past_due":
                db.table("subscriptions").update(
                    {"status": "past_due", "updated_at": now.isoformat()}
                ).eq("id", sub["id"]).execute()
                _send_email(
                    email,
                    "Your Pro renewal did not go through",
                    "<p>We couldn't collect your renewal — usually an expired card. Pro stays on "
                    "during a short grace period while you sort it.</p>"
                    f'<p><a href="{SITE}/account">Renew now</a></p>',
                )

    logger.info("Reconciliation done: %d renewed, %d lapsed.", renewed, lapsed)


if __name__ == "__main__":
    main()
