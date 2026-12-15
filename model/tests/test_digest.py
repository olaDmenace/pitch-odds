"""The weekly digest's pure half: the honest count and who sees which section."""

from __future__ import annotations

from datetime import UTC, date, datetime

from pitchodds.digest import (
    count_line,
    desk_week,
    digest_html,
    digest_text,
    digest_week,
    sample_context,
    tier_name,
)

TODAY = date(2026, 12, 14)


def _slip(day: str, status: str, target: int = 3, variant: int = 1) -> dict:
    return {
        "slip_date": day,
        "target_odds": target,
        "variant": variant,
        "combined_odds": 3.05,
        "status": status,
    }


def test_a_late_digest_still_belongs_to_its_monday() -> None:
    # 15 Dec 2026 was a Tuesday: GitHub's cron started Monday's digest 20 hours late.
    assert digest_week(date(2026, 12, 14)) == "2026-12-14"
    assert digest_week(date(2026, 12, 15)) == "2026-12-14"
    assert digest_week(date(2026, 12, 20)) == "2026-12-14"
    assert digest_week(date(2026, 12, 21)) == "2026-12-21"
    assert digest_week(date(2027, 1, 1)) == "2026-12-28"


def test_void_is_neither_a_win_nor_a_loss() -> None:
    week = desk_week(
        [_slip("2026-12-12", "won"), _slip("2026-12-12", "lost", 5), _slip("2026-12-11", "void")],
        TODAY,
    )
    assert (week["won"], week["lost"], week["void"]) == (1, 1, 1)
    assert count_line(week) == "1 landed, 1 missed, 1 void"


def test_misses_are_always_stated_even_at_zero() -> None:
    week = desk_week([_slip("2026-12-12", "won")], TODAY)
    assert count_line(week) == "1 landed, 0 missed"


def test_only_the_last_seven_days_and_never_todays_open_slips() -> None:
    week = desk_week(
        [
            _slip("2026-12-06", "won"),  # eight days back: out
            _slip("2026-12-07", "lost"),  # seven days back: in
            _slip("2026-12-14", "pending"),  # today's desk is not last week's record
        ],
        TODAY,
    )
    assert [s["slip_date"].isoformat() for s in week["rows"]] == ["2026-12-07"]


def test_rows_are_newest_first_then_shortest_tier() -> None:
    week = desk_week(
        [
            _slip("2026-12-11", "lost", 5),
            _slip("2026-12-12", "won", 3),
            _slip("2026-12-12", "won", 1),
        ],
        TODAY,
    )
    assert [(s["slip_date"].day, s["target_odds"]) for s in week["rows"]] == [
        (12, 1),
        (12, 3),
        (11, 5),
    ]


def test_tier_names_match_the_site() -> None:
    assert tier_name(1) == "Call of the Day"
    assert tier_name(2) == "The Banker"
    assert tier_name(0) == "Best of the day"
    assert tier_name(5, 2) == "5x slip B"


def test_member_sees_each_slip_and_a_non_member_only_the_count() -> None:
    ctx = sample_context(datetime(2026, 12, 14, tzinfo=UTC))
    line = count_line(ctx["week"])
    member = digest_html(member=True, site="https://x.test", today=TODAY, **ctx)
    free = digest_html(member=False, site="https://x.test", today=TODAY, **ctx)
    assert "Your week on the desk" in member and "The Banker" in member
    assert "Your week on the desk" not in free and "The Banker" not in free
    assert "Go Pro" in free and "Go Pro" not in member
    for html in (member, free):
        assert line in html  # the same true count for both
        assert "not betting advice" in html and "18+" in html
        assert html.count("#FDCD04") <= 2  # the hero colour is used once (constant + one block)


def test_plain_text_part_carries_the_count_and_the_disclaimer() -> None:
    ctx = sample_context(datetime(2026, 12, 14, tzinfo=UTC))
    text = digest_text(member=True, site="https://x.test", **ctx)
    assert count_line(ctx["week"]) in text
    assert "not betting advice" in text and "<" not in text


def test_team_names_are_escaped() -> None:
    ctx = sample_context(datetime(2026, 12, 14, tzinfo=UTC))
    ctx["upcoming"][0]["home"] = "A<b>&Co"
    html = digest_html(member=False, site="https://x.test", today=TODAY, **ctx)
    assert "A&lt;b&gt;&amp;Co" in html
