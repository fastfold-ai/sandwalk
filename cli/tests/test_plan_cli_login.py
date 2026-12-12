"""Plan sign-in progress can be cancelled before a browser opens."""

from agent.plan_cli import cancel_login, login_status, prepare_login


def test_prepare_login_reports_installing_when_the_cli_is_missing(monkeypatch) -> None:
    monkeypatch.setattr("agent.plan_cli.find_binary", lambda _kind: None)
    phase = prepare_login("cursor")
    assert phase == "installing"
    assert login_status("cursor")["detail"] == "Installing the Cursor CLI…"
    cancel_login("cursor")
    assert login_status("cursor")["phase"] == "idle"


def test_prepare_login_waits_when_the_cli_is_already_installed(monkeypatch) -> None:
    monkeypatch.setattr("agent.plan_cli.find_binary", lambda _kind: "/usr/bin/claude")
    assert prepare_login("claude") == "waiting"
    cancel_login("claude")
