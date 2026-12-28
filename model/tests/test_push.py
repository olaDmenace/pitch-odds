from pitchodds.push import summarise_tickets


def test_counts_only_accepted_tickets() -> None:
    s = summarise_tickets(
        ["a", "b", "c"],
        [
            {"status": "ok", "id": "1"},
            {
                "status": "error",
                "message": "Unable to retrieve the FCM server key",
                "details": {"error": "InvalidCredentials"},
            },
            {"status": "ok", "id": "2"},
        ],
    )
    assert s.accepted == 2
    assert s.errors == {"InvalidCredentials: Unable to retrieve the FCM server key": 1}
    assert s.dead_tokens == []


def test_dead_tokens_are_named_for_removal() -> None:
    s = summarise_tickets(
        ["a", "b"],
        [
            {"status": "error", "message": "gone", "details": {"error": "DeviceNotRegistered"}},
            {"status": "ok"},
        ],
    )
    assert s.dead_tokens == ["a"]
    assert s.accepted == 1


def test_a_short_or_malformed_reply_is_never_a_clean_send() -> None:
    s = summarise_tickets(["a", "b", "c"], [{"status": "ok"}, "nonsense"])  # type: ignore[list-item]
    assert s.accepted == 1
    assert s.errors == {"no ticket": 2}


def test_error_without_details() -> None:
    s = summarise_tickets(["a"], [{"status": "error"}])
    assert s.errors == {"unknown": 1}
