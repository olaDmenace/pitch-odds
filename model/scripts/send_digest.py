"""Weekly email digest — "Your week on PitchOdds".

Run from model/:  uv run python scripts/send_digest.py   (Mondays via weekly.yml)

One branded email per opted-in account (profiles.email_digest, default true): last week's
public record (hits AND misses — the honesty contract applies to email too), settled slips,
and the coming week's most confident calls, lightly personalised with the reader's followed
teams. No-ops politely without SMTP_HOST. Every email links to /account, where the digest
can be switched off.
"""

# ruff: noqa: E501  (inline-styled HTML email template lines don't wrap)

from __future__ import annotations

import logging
import os
from datetime import UTC, datetime, timedelta

from supabase import Client

from pitchodds.config import Settings
from pitchodds.db import make_client

logger = logging.getLogger("pitchodds.digest")

SITE = os.getenv("SITE_URL", "https://pitchodds.app")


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


def _week_slips(db: Client) -> dict:
    since = (datetime.now(UTC) - timedelta(days=7)).isoformat()
    rows = (
        db.table("daily_slips")
        .select("status")
        .in_("status", ["won", "lost"])
        .gte("settled_at", since)
        .limit(50)
        .execute()
        .data
    )
    return {"n": len(rows), "won": sum(1 for r in rows if r["status"] == "won")}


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


def _html(record: dict, slips: dict, upcoming: list[dict], yours: list[dict]) -> str:
    def row(f: dict) -> str:
        return (
            f'<tr><td style="padding:6px 0;color:#f4f4ef;font-size:14px">{f["home"]} v {f["away"]}'
            f'</td><td style="padding:6px 0;color:#9a9a93;font-size:12px;text-align:right">'
            f'{f["when"]} · top call {round(f["conf"] * 100)}% · '
            f'<a href="{SITE}/match/{f["id"]}" style="color:#c6f135">read</a></td></tr>'
        )

    hit_line = (
        f'{record["hits"]} of {record["n"]} 1X2 calls hit '
        f'({round(record["hits"] / record["n"] * 100)}%)'
        if record["n"]
        else "no matches resolved"
    )
    slip_line = f' · slips: {slips["won"]}/{slips["n"]} landed' if slips["n"] else ""
    yours_html = (
        (
            '<h3 style="color:#f4f4ef;font-size:15px;margin:20px 0 4px">Your teams this week</h3>'
            f'<table style="width:100%">{"".join(row(f) for f in yours[:6])}</table>'
        )
        if yours
        else ""
    )
    return f"""
<div style="background:#070707;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:520px;margin:0 auto;background:#0f0f0e;border:1px solid #2a2a27;border-radius:16px;padding:28px;">
    <div style="font-size:22px;font-weight:800;color:#f4f4ef;">Pitch<span style="color:#c6f135;">Odds</span></div>
    <h2 style="color:#f4f4ef;font-size:18px;margin:18px 0 4px;">Your week on PitchOdds</h2>
    <p style="color:#9a9a93;font-size:13px;line-height:20px;margin:0;">
      Last week: <b style="color:#f4f4ef">{hit_line}</b>{slip_line} —
      <a href="{SITE}/results" style="color:#c6f135">the full record</a>, misses included.
    </p>
    {yours_html}
    <h3 style="color:#f4f4ef;font-size:15px;margin:20px 0 4px">The week ahead — most confident calls</h3>
    <table style="width:100%">{"".join(row(f) for f in upcoming[:5])}</table>
    <hr style="border:none;border-top:1px solid #2a2a27;margin:22px 0 14px;">
    <p style="color:#9a9a93;font-size:11px;line-height:16px;margin:0;">
      Statistics &amp; information — never betting advice. 18+.<br>
      Manage or switch off this digest from <a href="{SITE}/account" style="color:#c6f135">your account</a>.
    </p>
  </div>
</div>"""


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    host = os.getenv("SMTP_HOST", "").strip()
    if not host:
        logger.info("SMTP_HOST not set — weekly digest skipped.")
        return

    import smtplib
    from email.mime.text import MIMEText

    db = make_client(Settings.from_env())
    recipients = _recipients(db)
    if not recipients:
        logger.info("No opted-in recipients.")
        return
    record = _week_record(db)
    slips = _week_slips(db)
    upcoming = sorted(_upcoming(db), key=lambda f: -f["conf"])
    follows = _follows(db)

    port = int(os.getenv("SMTP_PORT", "587"))
    sender = os.getenv("EMAIL_FROM", "PitchOdds <contact@pitchodds.app>")
    sent = 0
    with smtplib.SMTP(host, port, timeout=30) as smtp:
        smtp.starttls()
        smtp.login(os.getenv("SMTP_USER", "").strip(), os.getenv("SMTP_PASS", "").strip())
        for r in recipients:
            mine = follows.get(r["id"], set())
            yours = [
                f
                for f in sorted(upcoming, key=lambda f: f["when"])
                if f["home_team_id"] in mine or f["away_team_id"] in mine
            ]
            msg = MIMEText(_html(record, slips, upcoming, yours), "html", "utf-8")
            msg["Subject"] = "Your week on PitchOdds"
            msg["From"] = sender
            msg["To"] = r["email"]
            try:
                smtp.send_message(msg)
                sent += 1
            except smtplib.SMTPException:
                logger.warning("digest failed for %s", r["email"])
    logger.info("Weekly digest sent to %d of %d recipients.", sent, len(recipients))


if __name__ == "__main__":
    main()
