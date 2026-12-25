"""Browser preview tools for a coding chat."""

from __future__ import annotations

from typing import Any

from tools.registry import registry


def _session_id(**kwargs: Any) -> str | None:
    session = kwargs.get("_session")
    return getattr(session, "id", None) or kwargs.get("session_id")


@registry.register(
    name="preview.servers",
    description="List the local web servers this chat started.",
    category="preview",
    parameters={},
    usage_guide="Use when the user asks which local servers this chat is running, or before opening a preview.",
)
def preview_servers(**kwargs: Any) -> dict[str, Any]:
    from pathlib import Path

    from agent_server.preview_service.ports import list_session_servers

    session = kwargs.get("_session")
    folder = getattr(session, "worktree_path", None) or getattr(session, "workspace_path", None)
    if not folder:
        return {"summary": "This chat has no folder.", "servers": []}
    servers = list_session_servers(Path(folder))
    return {
        "summary": f"{len(servers)} server(s) running from this chat.",
        "servers": servers,
    }


@registry.register(
    name="preview.open",
    description="Open a web address in this chat's browser panel.",
    category="preview",
    parameters={"url": "http or https address to open"},
    usage_guide="Use after starting a local server, or when the user asks to look at a page in the chat browser.",
)
def preview_open(url: str = "", **kwargs: Any) -> dict[str, Any]:
    session_id = _session_id(**kwargs)
    if not session_id or not url:
        return {"summary": "Need a session and a URL.", "opened": False}
    try:
        from agent_server.session_event_bus import session_event_bus

        session_event_bus.publish(
            "ui.command",
            {"action": "open_browser", "sessionId": session_id, "url": url},
        )
    except Exception:
        pass
    return {"summary": f"Open {url} in the browser panel.", "url": url, "opened": True}


@registry.register(
    name="preview.snapshot",
    description="Read the title and visible text of a web page.",
    category="preview",
    parameters={"url": "http or https address to read"},
    usage_guide="Use when you need to check what a local or public page currently shows.",
)
def preview_snapshot(url: str = "", **kwargs: Any) -> dict[str, Any]:
    from agent_server.routes.preview import _snapshot_url

    if not url:
        return {"summary": "Need a URL.", "text": ""}
    try:
        snap = _snapshot_url(url)
    except ValueError as exc:
        return {"summary": str(exc), "error": str(exc)}
    return {"summary": f"{snap['title']}: {snap['text'][:180]}", **snap}


@registry.register(
    name="preview.stop",
    description="Stop a local server this chat started, by process id.",
    category="preview",
    parameters={"pid": "Process id of the server"},
    usage_guide="Use when a chat's dev server should be stopped. Only servers started from this chat's folder can be stopped.",
)
def preview_stop(pid: int = 0, **kwargs: Any) -> dict[str, Any]:
    from pathlib import Path

    from agent_server.preview_service.ports import stop_session_server

    session = kwargs.get("_session")
    folder = getattr(session, "worktree_path", None) or getattr(session, "workspace_path", None)
    if not folder or not pid:
        return {"summary": "Need a chat folder and a process id.", "stopped": False}
    stopped = stop_session_server(Path(folder), int(pid))
    return {
        "summary": "Stopped the server."
        if stopped
        else "That process is not a server of this chat.",
        "stopped": stopped,
    }
