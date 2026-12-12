from agent.client_identity import sandwalk_client_label, sandwalk_user_agent


def test_cli_is_the_default(monkeypatch):
    monkeypatch.delenv("SANDWALK_CLIENT", raising=False)
    monkeypatch.delenv("SANDWALK_SUPERVISED", raising=False)
    assert sandwalk_client_label() == "CLI"
    assert "(CLI;" in sandwalk_user_agent()


def test_windows_client(monkeypatch):
    monkeypatch.setenv("SANDWALK_CLIENT", "windows")
    assert sandwalk_client_label() == "Windows"
    assert "(Windows;" in sandwalk_user_agent()


def test_explicit_client_wins(monkeypatch):
    monkeypatch.setenv("SANDWALK_CLIENT", "ubuntu")
    monkeypatch.setenv("SANDWALK_SUPERVISED", "menubar")
    assert sandwalk_client_label() == "Ubuntu"
    assert "(Ubuntu;" in sandwalk_user_agent()


def test_supervised_mac_and_ubuntu(monkeypatch):
    monkeypatch.delenv("SANDWALK_CLIENT", raising=False)
    monkeypatch.setenv("SANDWALK_SUPERVISED", "menubar")
    import agent.client_identity as mod

    monkeypatch.setattr(mod.sys, "platform", "darwin")
    assert sandwalk_client_label() == "Mac"
    monkeypatch.setattr(mod.sys, "platform", "linux")
    assert sandwalk_client_label() == "Ubuntu"
