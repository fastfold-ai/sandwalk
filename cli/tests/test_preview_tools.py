"""Preview tools the coding agent can call."""

from __future__ import annotations

from types import SimpleNamespace

from tools.preview import preview_open, preview_servers


def test_preview_servers_needs_a_folder() -> None:
    result = preview_servers(_session=SimpleNamespace(workspace_path=None, worktree_path=None))
    assert result["servers"] == []


def test_preview_open_publishes_the_url(monkeypatch) -> None:
    published: list[tuple[str, dict]] = []

    class Bus:
        def publish(self, event: str, payload: dict) -> None:
            published.append((event, payload))

    monkeypatch.setattr("agent_server.session_event_bus.session_event_bus", Bus())
    result = preview_open("http://localhost:5173/", _session=SimpleNamespace(id="s1"))
    assert result["opened"] is True
    assert published[0][1]["action"] == "open_browser"
    assert published[0][1]["url"] == "http://localhost:5173/"
