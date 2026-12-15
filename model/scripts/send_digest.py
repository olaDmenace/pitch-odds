"""Weekly email digest — "Your week on PitchOdds".

Run from model/:  uv run python scripts/send_digest.py   (Mondays via weekly.yml)

At most one digest a week: the week is claimed in ops_state before the first email, and a run
that finds it claimed sends nothing. weekly.yml has two triggers (live-tick on time, GitHub's
cron as the fallback), and this is what keeps the second one quiet.

One branded email per opted-in account (profiles.email_digest, default true): last week's
public record (hits AND misses — the honesty contract applies to email too), the week's
slips, and the coming week's most confident calls, lightly personalised with the reader's
followed teams. Members also get "Your week on the desk": every slip they could see before
kickoff, listed with how it ended; everyone else gets the same count in one line. No-ops
politely without SMTP_HOST. Every email links to /account, where the digest can be switched
off.

What it says and how it looks live in pitchodds.digest (pure, tested). To look at it without
sending anything:  uv run python scripts/send_digest.py --preview <dir>
"""

from __future__ import annotations

import logging
import os
import sys
from datetime import UTC, datetime, timedelta

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client
from pitchodds.digest import (
    DIGEST_STATE_KEY,
    desk_week,
    digest_html,
    digest_text,
    digest_week,
    sample_context,
)

logger = logging.getLogger("pitchodds.digest")

SITE = os.getenv("SITE_URL", "https://pitchodds.app")


def _claimed_week(db: Client) -> str | None:
    rows = db.table("ops_state").select("value").eq("key", DIGEST_STATE_KEY).execute().data
    return rows[0]["value"].get("week") if rows else None


def _claim_week(db: Client, week: str, now: datetime) -> None:
    db.table("ops_state").upsert(
        {"key": DIGEST_STATE_KEY, "value": {"week": week}, "updated_at": now.isoformat()},
        on_conflict="key",
    ).execute()


def _release_week(db: Client) -> None:
    db.table("ops_state").delete().eq("key", DIGEST_STATE_KEY).execute()


def _week_record(db: Client) -> dict:
    since = (datetime.now(UTC) - timedelta(days=7)).isoformat()
    rows = (
        db.table("prediction_scores")
        .select("hit_1x2")
        .gte("utc_date", since)
        .limit(1000)
        .execute()
        .data
    )
    hits = sum(1 for r in rows if r["hit_1x2"])
    return {"n": len(rows), "hits": hits}


def _week_slips(db: Client) -> list[dict]:
    """Every slip published in the last seven days, whatever became of it."""
    since = (datetime.now(UTC).date() - timedelta(days=7)).isoformat()
    return (
        db.table("daily_slips")
        .select("slip_date, target_odds, variant, combined_odds, status")
        .gte("slip_date", since)
        .order("slip_date", desc=True)
        .limit(100)
        .execute()
        .data
    )


def _member_ids(db: Client, now: datetime) -> set[str]:
    """Profiles Pro applies to right now. The same rule as the database's is_pro() and
    send_push._entitled_ids: an active or trialing subscription inside its period, an admin,
    or a free pass still running."""
    subs = (
        db.table("subscriptions")
        .select("profile_id, current_period_end")
        .in_("status", ["active", "trialing"])
        .execute()
        .data
    )
    ids = {
        s["profile_id"]
        for s in subs
        if s.get("current_period_end") is None or s["current_period_end"] > now.isoformat()
    }
    ids |= {a["id"] for a in db.table("profiles").select("id").eq("role", "admin").execute().data}
    running = db.table("profiles").select("id").gt("pro_pass_until", now.isoformat()).execute().data
    return ids | {p["id"] for p in running}


def _upcoming(db: Client) -> list[dict]:
    """Next 7 days' five most confident calls, plus raw fixtures for personalisation."""
    now = datetime.now(UTC)
    matches = (
        db.table("matches")
        .select("id, home_team_id, away_team_id, utc_date")
        .in_("status", ["SCHEDULED", "TIMED"])
        .gte("utc_date", now.isoformat())
        .lte("utc_date", (now + timedelta(days=7)).isoformat())
        .order("utc_date")
        .limit(300)
        .execute()
        .data
    )
    if not matches:
        return []
    ids = [m["id"] for m in matches]
    preds: dict[int, dict] = {}
    for i in range(0, len(ids), 100):
        page = (
            db.table("predictions")
            .select("match_id, created_at, p_home, p_draw, p_away")
            .in_("match_id", ids[i : i + 100])
            .order("created_at", desc=True)
            .limit(1000)
            .execute()
            .data
        )
        for p in page:
            preds.setdefault(p["match_id"], p)
    team_ids = sorted({m["home_team_id"] for m in matches} | {m["away_team_id"] for m in matches})
    names: dict[int, str] = {}
    for i in range(0, len(team_ids), 200):
        teams = (
            db.table("teams")
            .select("id, name, short_name")
            .in_("id", team_ids[i : i + 200])
            .execute()
            .data
        )
        names.update({t["id"]: (t["short_name"] or t["name"]) for t in teams})
    out = []
    for m in matches:
        p = preds.get(m["id"])
        if p is None:
            continue
        conf = max(p["p_home"], p["p_draw"], p["p_away"])
        out.append(
            {
                "id": m["id"],
                "home": names.get(m["home_team_id"], "?"),
                "away": names.get(m["away_team_id"], "?"),
                "home_team_id": m["home_team_id"],
                "away_team_id": m["away_team_id"],
                "when": m["utc_date"][:10],
                "conf": conf,
            }
        )
    return out


def _recipients(db: Client) -> list[dict]:
    return (
        db.table("profiles")
        .select("id, email")
        .eq("email_digest", True)
        .not_.is_("email", "null")
        .limit(5000)
        .execute()
        .data
    )


def _follows(db: Client) -> dict[str, set[int]]:
    rows = db.table("team_follows").select("profile_id, team_id").limit(10000).execute().data
    out: dict[str, set[int]] = {}
    for r in rows:
        out.setdefault(r["profile_id"], set()).add(r["team_id"])
    return out


def _preview(out_dir: str) -> None:
    """Write the member and non-member digests to files, from made-up data. Sends nothing
    and reads nothing: this is how the template is looked at."""
    from pathlib import Path

    now = datetime.now(UTC)
    ctx = sample_context(now)
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for name, member in (("digest_member", True), ("digest_free", False)):
        html = digest_html(member=member, site=SITE, today=now.date(), **ctx)
        (out / f"{name}.html").write_text(html, encoding="utf-8")
        (out / f"{name}.txt").write_text(digest_text(member=member, site=SITE, **ctx), "utf-8")
        logger.info("Wrote %s", out / f"{name}.html")


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    if len(sys.argv) > 2 and sys.argv[1] == "--preview":
        _preview(sys.argv[2])
        return
    host = os.getenv("SMTP_HOST", "").strip()
    if not host:
        logger.info("SMTP_HOST not set — weekly digest skipped.")
        return

    import smtplib
    from email.mime.multipart import MIMEMultipart
    from email.mime.text import MIMEText

    db = make_client(Settings.from_env())
    this_week = digest_week(datetime.now(UTC).date())
    if _claimed_week(db) == this_week:
        logger.info("The digest for the week of %s was already sent - nothing to do.", this_week)
        return
    recipients = _recipients(db)
    if not recipients:
        logger.info("No opted-in recipients.")
        return
    now = datetime.now(UTC)
    record = _week_record(db)
    week = desk_week(_week_slips(db), now.date())
    upcoming = sorted(_upcoming(db), key=lambda f: -f["conf"])
    follows = _follows(db)
    members = _member_ids(db, now)

    port = int(os.getenv("SMTP_PORT", "587"))
    sender = os.getenv("EMAIL_FROM", "PitchOdds <contact@pitchodds.app>")
    sent = 0
    with smtplib.SMTP(host, port, timeout=30) as smtp:
        smtp.starttls()
        smtp.login(os.getenv("SMTP_USER", "").strip(), os.getenv("SMTP_PASS", "").strip())
        # Claimed after the login works and before the first email: a run that dies halfway
        # must not email the same people again.
        _claim_week(db, this_week, now)
        for r in recipients:
            mine = follows.get(r["id"], set())
            yours = [
                f
                for f in sorted(upcoming, key=lambda f: f["when"])
                if f["home_team_id"] in mine or f["away_team_id"] in mine
            ]
            member = r["id"] in members
            # Plain text first, HTML last: a client shows the last part it can render.
            msg = MIMEMultipart("alternative")
            msg.attach(
                MIMEText(digest_text(record, week, upcoming, yours, member, SITE), "plain", "utf-8")
            )
            msg.attach(
                MIMEText(
                    digest_html(record, week, upcoming, yours, member, SITE, now.date()),
                    "html",
                    "utf-8",
                )
            )
            msg["Subject"] = "Your week on PitchOdds"
            msg["From"] = sender
            msg["To"] = r["email"]
            try:
                smtp.send_message(msg)
                sent += 1
            except smtplib.SMTPException:
                logger.warning("digest failed for %s", r["email"])
    logger.info(
        "Weekly digest sent to %d of %d recipients (%d members).",
        sent,
        len(recipients),
        sum(1 for r in recipients if r["id"] in members),
    )
    if sent == 0:
        _release_week(db)  # nobody got it, so a retry is safe
        sys.exit(1)


if __name__ == "__main__":
    main()
