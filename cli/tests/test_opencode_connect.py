"""The OpenCode CLI key can be read. It is never required in status."""

import json

from agent import opencode_connect


def test_read_cli_key(tmp_path) -> None:
    path = tmp_path / "auth.json"
    path.write_text(
        json.dumps({"opencode": {"type": "api", "key": "test-opencode-key"}}),
        encoding="utf-8",
    )
    assert opencode_connect.read_cli_key(path) == "test-opencode-key"


def test_status_hides_the_key(monkeypatch) -> None:
    monkeypatch.setattr(opencode_connect, "read_cli_key", lambda path=None: None)
    monkeypatch.setattr(opencode_connect, "sandwalk_connected", lambda: False)
    assert opencode_connect.status() == {"connected": False, "available": False}
