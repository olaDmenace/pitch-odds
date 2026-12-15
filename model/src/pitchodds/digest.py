"""Weekly digest email: the pure half (what it says and how it looks).

scripts/send_digest.py does the reading and the sending; everything here is a function of
its arguments, so it is unit-tested and can be rendered to a file without a database.

The look is the site's "Matchday" theme (web/app/globals.css), written out as literals
because email clients read neither CSS variables nor web fonts reliably:

- page #F3F2EE, blocks #E9E7E2, rows #FFFFFF, ink #0E0E0E, muted #5F5E59
- signal #FF4B1F for the wordmark and links (#C9340E on light, for contrast)
- hero #FDCD04 used ONCE per email, behind the week's headline numbers
- Teko for display type, falling back to a condensed face where Teko is not installed

web/lib/emails.ts and supabase/templates/*.html carry the same shell. Change one, change
the others.
"""

# ruff: noqa: E501  (inline-styled HTML email lines do not wrap)

from __future__ import annotations

from datetime import date, datetime, timedelta
from html import escape
from typing import Any

PAGE = "#F3F2EE"
BLOCK = "#E9E7E2"
SURFACE = "#FFFFFF"
INK = "#0E0E0E"
MUT = "#5F5E59"
RULE = "#D5D2CA"
SIGNAL = "#FF4B1F"
SIGNAL_INK = "#C9340E"
HERO = "#FDCD04"
HIT = "#15803D"

DISPLAY = "Teko,'Oswald','Roboto Condensed','Arial Narrow','Helvetica Neue',Arial,sans-serif"
SANS = "Archivo,'Helvetica Neue',Helvetica,Arial,sans-serif"

TIER_NAMES = {0: "Best of the day", 1: "Call of the Day", 2: "The Banker"}

DISCLAIMER = "Statistics and information - not betting advice. 18+."


def tier_name(target_odds: int, variant: int | None = 1) -> str:
    """The name a slip goes by on the site, with ' B' for a tier's second slip."""
    name = TIER_NAMES.get(target_odds, f"{target_odds}x slip")
    return f"{name} B" if variant == 2 else name


# ops_state row naming the last week whose digest was claimed. Shared with the trigger in
# supabase/functions/live-tick/weekly.ts: change one, change the other.
DIGEST_STATE_KEY = "weekly_digest"


def digest_week(today: date) -> str:
    """The Monday of ``today``'s week. A digest that runs late still belongs to that week."""
    return (today - timedelta(days=today.weekday())).isoformat()


def desk_week(slips: list[dict[str, Any]], today: date, days: int = 7) -> dict[str, Any]:
    """The slips published in the ``days`` before ``today``, counted honestly.

    A void slip is neither a win nor a loss, and a slip still open is none of the three.
    Rows are returned newest first, shortest tier first within a day.
    """
    since = today - timedelta(days=days)
    rows = []
    for s in slips:
        d = (
            s["slip_date"]
            if isinstance(s["slip_date"], date)
            else date.fromisoformat(s["slip_date"])
        )
        if since <= d < today or (d == today and s.get("status") != "pending"):
            rows.append({**s, "slip_date": d})
    order = {1: 0, 2: 1, 3: 2, 5: 3, 0: 4}
    rows.sort(
        key=lambda s: (
            -s["slip_date"].toordinal(),
            order.get(s["target_odds"], 9),
            s.get("variant") or 1,
        )
    )
    count = {
        k: sum(1 for s in rows if s.get("status") == k) for k in ("won", "lost", "void", "pending")
    }
    return {"rows": rows, **count}


def count_line(week: dict[str, Any]) -> str:
    """'9 landed, 14 missed, 1 void' - zero void or open slips are left out, misses never are."""
    parts = [f"{week['won']} landed", f"{week['lost']} missed"]
    if week["void"]:
        parts.append(f"{week['void']} void")
    if week["pending"]:
        parts.append(f"{week['pending']} still open")
    return ", ".join(parts)


# ---------------------------------------------------------------- building blocks


def shell(title: str, body_html: str, preheader: str, site: str, label: str = "") -> str:
    """The one frame every PitchOdds email sits in. Forced light, so dark-mode clients do not
    invert the yellow and the ink into something unreadable."""
    label_html = (
        f'<div style="font-family:{SANS};font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:{MUT};padding-bottom:8px">{escape(label)}</div>'
        if label
        else ""
    )
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>{escape(title)}</title>
</head>
<body style="margin:0;padding:0;background:{PAGE};color:{INK};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:{PAGE}">{escape(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{PAGE}" style="background:{PAGE}">
<tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px">
<tr><td style="padding:0 4px 18px;font-family:{DISPLAY};font-size:32px;font-weight:700;line-height:1;letter-spacing:.02em;text-transform:uppercase;color:{INK}">
<a href="{site}" style="color:{INK};text-decoration:none">Pitch<span style="color:{SIGNAL}">Odds</span></a>
</td></tr>
<tr><td style="padding:0 4px 16px">
{label_html}
<h1 style="margin:0;font-family:{DISPLAY};font-size:44px;font-weight:700;line-height:.92;text-transform:uppercase;color:{INK}">{escape(title)}</h1>
</td></tr>
{body_html}
<tr><td style="padding:18px 4px 0;font-family:{SANS};font-size:11.5px;line-height:1.55;color:{MUT}">
{DISCLAIMER}<br>
Every result is scored in public, wins and losses alike.
<a href="{site}/results" style="color:{SIGNAL_INK}">The record</a> &middot;
<a href="{site}/account" style="color:{MUT}">Manage or switch off these emails</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>"""


def block(inner_html: str, tone: str = BLOCK, radius: int = 16) -> str:
    """A flat block, the site's basic container. One table row of the shell."""
    return (
        f'<tr><td style="padding:0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">'
        f'<tr><td bgcolor="{tone}" style="background:{tone};border-radius:{radius}px;padding:22px 20px;font-family:{SANS};font-size:14.5px;line-height:1.6;color:{INK}">'
        f"{inner_html}</td></tr></table></td></tr>"
    )


def heading(text: str) -> str:
    return f'<h2 style="margin:0 0 10px;font-family:{DISPLAY};font-size:28px;font-weight:600;line-height:.95;text-transform:uppercase;color:{INK}">{escape(text)}</h2>'


def label(text: str) -> str:
    return f'<div style="font-family:{SANS};font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:{MUT}">{escape(text)}</div>'


def numeral(value: str, unit: str = "", size: int = 60) -> str:
    """The big condensed number, with its quieter half-size unit."""
    unit_html = (
        f'<span style="font-size:{size // 2}px;opacity:.55">{escape(unit)}</span>' if unit else ""
    )
    return f'<div style="font-family:{DISPLAY};font-size:{size}px;font-weight:700;line-height:.9;color:{INK}">{escape(value)}{unit_html}</div>'


def chip(status: str) -> str:
    """Hit, Miss, Void or Open: always a word, never colour alone, all the same size."""
    text, bg, fg, border = {
        "won": ("Hit", HIT, "#FFFFFF", HIT),
        "lost": ("Miss", INK, PAGE, INK),
        "void": ("Void", "transparent", MUT, RULE),
    }.get(status, ("Open", "transparent", MUT, MUT))
    return (
        f'<span style="display:inline-block;font-family:{DISPLAY};font-size:15px;font-weight:600;line-height:1;letter-spacing:.03em;'
        f'text-transform:uppercase;padding:5px 10px 3px;border-radius:999px;border:1px solid {border};background:{bg};color:{fg}">{text}</span>'
    )


def button(href: str, text: str) -> str:
    return (
        f'<a href="{href}" style="display:inline-block;margin-top:14px;background:{INK};color:{PAGE};font-family:{DISPLAY};font-size:19px;'
        f'font-weight:600;line-height:1;letter-spacing:.04em;text-transform:uppercase;padding:15px 18px 12px;border-radius:10px;text-decoration:none">{escape(text)} &rarr;</a>'
    )


def _rows(cells: list[tuple[str, str, str]]) -> str:
    """White rows on a block: (bold left, muted under it, right-hand html)."""
    out = []
    for i, (left, sub, right) in enumerate(cells):
        gap = "padding-top:6px" if i else ""
        out.append(
            f'<tr><td style="{gap}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
            f'<td bgcolor="{SURFACE}" style="background:{SURFACE};border-radius:12px 0 0 12px;padding:11px 14px;font-family:{SANS}">'
            f'<div style="font-size:14.5px;font-weight:700;line-height:1.3;color:{INK}">{left}</div>'
            f'<div style="font-size:12.5px;line-height:1.4;color:{MUT}">{sub}</div></td>'
            f'<td bgcolor="{SURFACE}" align="right" valign="middle" style="background:{SURFACE};border-radius:0 12px 12px 0;padding:11px 14px;white-space:nowrap;font-family:{SANS};font-size:12.5px;color:{MUT}">{right}</td>'
            f"</tr></table></td></tr>"
        )
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">{"".join(out)}</table>'


def _day(d: date) -> str:
    return f"{d.strftime('%a')} {d.day} {d.strftime('%b')}"


# ---------------------------------------------------------------- the digest


def _when(value: str) -> str:
    """'2026-12-12' -> 'Sat 12 Dec'; anything else is shown as given."""
    try:
        return _day(date.fromisoformat(value[:10]))
    except ValueError:
        return value


def _fixture_cells(fixtures: list[dict[str, Any]], site: str) -> list[tuple[str, str, str]]:
    return [
        (
            f'{escape(f["home"])} v {escape(f["away"])}',
            f'{escape(_when(f["when"]))} &middot; top call {round(f["conf"] * 100)}%',
            f'<a href="{site}/match/{f["id"]}" style="color:{SIGNAL_INK};font-weight:700">Read &rarr;</a>',
        )
        for f in fixtures
    ]


def digest_html(
    record: dict[str, int],
    week: dict[str, Any],
    upcoming: list[dict[str, Any]],
    yours: list[dict[str, Any]],
    member: bool,
    site: str,
    today: date,
) -> str:
    """The weekly digest. ``member`` decides whether the desk section lists the slips."""
    settled = week["won"] + week["lost"]
    # The one yellow block: last week in two numbers, misses counted in both.
    hero_cells = []
    if record["n"]:
        hero_cells.append(
            numeral(str(record["hits"]), f'/{record["n"]}')
            + f'<div style="padding-top:8px">{label("1X2 calls landed")}</div>'
        )
    if settled:
        hero_cells.append(
            numeral(str(week["won"]), f"/{settled}")
            + f'<div style="padding-top:8px">{label("Slips landed")}</div>'
        )
    if hero_cells:
        cols = "".join(f'<td valign="top" style="padding-right:28px">{c}</td>' for c in hero_cells)
        hero_inner = (
            f'{label("Last week, on the record")}<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px"><tr>{cols}</tr></table>'
            f'<p style="margin:14px 0 0;font-size:13.5px;line-height:1.55;color:{INK}">Every call and every slip is scored in public, the misses with the hits. '
            f'<a href="{site}/results" style="color:{INK};font-weight:700">See the full record</a>.</p>'
        )
    else:
        hero_inner = f'{label("Last week")}<p style="margin:10px 0 0;font-size:14.5px;color:{INK}">No matches in our competitions finished last week, so there is nothing to score.</p>'
    parts = [block(hero_inner, tone=HERO, radius=24)]

    if week["rows"]:
        if member:
            cells = [
                (
                    escape(tier_name(s["target_odds"], s.get("variant"))),
                    f'{_day(s["slip_date"])} &middot; {float(s["combined_odds"]):.2f}x combined',
                    chip(s.get("status", "pending")),
                )
                for s in week["rows"]
            ]
            parts.append(
                block(
                    heading("Your week on the desk")
                    + f'<p style="margin:0 0 12px;color:{MUT};font-size:13.5px">The slips you could see before kickoff in the last seven days: <b style="color:{INK}">{count_line(week)}</b>.</p>'
                    + _rows(cells)
                    + f'<p style="margin:12px 0 0;font-size:12.5px;color:{MUT}">A void slip had no leg played, so it is neither a win nor a loss. <a href="{site}/slips" style="color:{SIGNAL_INK}">Today\'s desk</a></p>'
                )
            )
        else:
            parts.append(
                block(
                    heading("The members' desk last week")
                    + f'<p style="margin:0;color:{INK}">{len(week["rows"])} slips went out before kickoff: <b>{count_line(week)}</b>. '
                    f"Each one is on the public record now. Pro shows them while they are still open.</p>"
                    + button(f"{site}/account", "Go Pro")
                )
            )

    if yours:
        parts.append(
            block(heading("Your teams this week") + _rows(_fixture_cells(yours[:6], site)))
        )
    if upcoming:
        parts.append(
            block(
                heading("The week ahead")
                + f'<p style="margin:0 0 12px;color:{MUT};font-size:13.5px">The matches where the model is most sure of its pick.</p>'
                + _rows(_fixture_cells(upcoming[:5], site))
            )
        )

    return shell(
        "Your week on PitchOdds",
        "".join(parts),
        preheader=_preheader(record, week),
        site=site,
        label=f"Week to {_day(today)}",
    )


def _preheader(record: dict[str, int], week: dict[str, Any]) -> str:
    bits = []
    if record["n"]:
        bits.append(f'{record["hits"]} of {record["n"]} 1X2 calls landed')
    if week["rows"]:
        bits.append(f"slips: {count_line(week)}")
    return "Last week: " + "; ".join(bits) + "." if bits else "The week ahead on PitchOdds."


def digest_text(
    record: dict[str, int],
    week: dict[str, Any],
    upcoming: list[dict[str, Any]],
    yours: list[dict[str, Any]],
    member: bool,
    site: str,
) -> str:
    """The same email as plain text, for clients that show no HTML."""
    out = ["YOUR WEEK ON PITCHODDS", ""]
    if record["n"]:
        out.append(f'Last week: {record["hits"]} of {record["n"]} 1X2 calls landed.')
    if week["rows"]:
        out.append(f"Slips: {count_line(week)}.")
    out += [f"The full record, misses included: {site}/results", ""]
    if week["rows"] and member:
        out.append("YOUR WEEK ON THE DESK")
        for s in week["rows"]:
            status = {"won": "Hit", "lost": "Miss", "void": "Void"}.get(s.get("status", ""), "Open")
            out.append(
                f'- {_day(s["slip_date"])}  {tier_name(s["target_odds"], s.get("variant"))}  {float(s["combined_odds"]):.2f}x  {status}'
            )
        out.append("")
    elif week["rows"]:
        out += [f"Pro shows the slips before kickoff: {site}/account", ""]
    for title, rows in (("YOUR TEAMS THIS WEEK", yours[:6]), ("THE WEEK AHEAD", upcoming[:5])):
        if rows:
            out.append(title)
            out += [
                f'- {f["home"]} v {f["away"]}, {_when(f["when"])}, top call {round(f["conf"] * 100)}%: {site}/match/{f["id"]}'
                for f in rows
            ]
            out.append("")
    out += [DISCLAIMER, f"Manage or switch off this digest: {site}/account"]
    return "\n".join(out)


def sample_context(today: datetime) -> dict[str, Any]:
    """Made-up data for previews (scripts/send_digest.py --preview). Never sent."""
    d = today.date()
    statuses = ["won", "lost", "lost", "won", "lost", "void", "lost", "won", "lost"]
    tiers = [
        (1, 1, 1.44),
        (3, 1, 3.03),
        (5, 1, 5.08),
        (1, 1, 1.31),
        (2, 1, 1.57),
        (3, 2, 3.15),
        (5, 2, 5.17),
        (1, 1, 1.22),
        (0, 1, 4.28),
    ]
    slips = [
        {
            "slip_date": d - timedelta(days=1 + i // 3),
            "target_odds": t,
            "variant": v,
            "combined_odds": o,
            "status": s,
        }
        for i, ((t, v, o), s) in enumerate(zip(tiers, statuses, strict=True))
    ]
    fixtures = [
        {
            "id": 1000 + i,
            "home": h,
            "away": a,
            "when": (d + timedelta(days=i + 1)).isoformat(),
            "conf": c,
        }
        for i, (h, a, c) in enumerate(
            [
                ("Northfield", "Harbour City", 0.78),
                ("Redbridge", "Kingsway", 0.74),
                ("Eastmoor", "Lakeside", 0.71),
                ("Westvale", "Ironbridge", 0.69),
                ("Southport Town", "Millbank", 0.66),
            ]
        )
    ]
    return {
        "record": {"n": 41, "hits": 23},
        "week": desk_week(slips, d),
        "upcoming": fixtures,
        "yours": fixtures[1:3],
    }
