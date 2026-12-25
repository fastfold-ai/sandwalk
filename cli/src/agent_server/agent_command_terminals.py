"""Run agent shell commands in a PTY the UI can open as a terminal tab.

Foreground commands wait for exit and return the captured output. A trailing
``&`` (or ``background=True``) leaves the process running and returns after a
short startup window so a dev server can keep logging in its tab.
"""

from __future__ import annotations

import asyncio
import re
import time
from typing import Any

from agent.coding_agents.flag import coding_features_enabled

_ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07|\x1b.")
_deps: Any = None

# How long a background command may print before the tool returns.
BACKGROUND_SETTLE_S = 1.2


def bind_agent_terminal_deps(deps: Any) -> None:
    global _deps
    _deps = deps


def agent_terminal_deps() -> Any:
    return _deps


def command_is_background(command: str, background: bool | None = None) -> bool:
    if background:
        return True
    stripped = str(command or "").rstrip()
    return stripped.endswith("&") and not stripped.endswith("&&")


def strip_background_marker(command: str) -> str:
    stripped = str(command or "").rstrip()
    if stripped.endswith("&") and not stripped.endswith("&&"):
        return stripped[:-1].rstrip()
    return str(command or "")


def plain_terminal_text(data: bytes | bytearray) -> str:
    text = (
        bytes(data)
        .decode("utf-8", errors="replace")
        .replace("\r\n", "\n")
        .replace("\r", "\n")
    )
    return _ANSI.sub("", text)


def _clip_title(command: str) -> str:
    text = " ".join(str(command or "").split())
    if len(text) <= 48:
        return text or "Command"
    return text[:45] + "…"


def _publish_terminals_changed(session_id: str, terminal_id: str, status: str) -> None:
    from agent_server.session_event_bus import session_event_bus

    session_event_bus.publish(
        "ui.command",
        {
            "action": "refresh_terminals",
            "sessionId": session_id,
            "terminalId": terminal_id,
            "status": status,
        },
    )


def _session_id_from(session: Any) -> str | None:
    if session is None:
        return None
    for attr in ("agent_session_id", "session_id"):
        value = str(getattr(session, attr, "") or "").strip()
        if value:
            return value
    trajectory = getattr(session, "trajectory", None)
    value = str(getattr(trajectory, "session_id", "") or "").strip()
    return value or None


def can_run_in_terminal(session: Any) -> bool:
    if not coding_features_enabled():
        return False
    if _deps is None:
        return False
    return bool(_session_id_from(session))


async def _mark_exited_when_done(session_id: str, terminal_id: str, pty_id: str) -> None:
    """Background commands stay running after the tool returns; flip the tab when they stop."""
    deps = _deps
    if deps is None:
        return
    while True:
        live = deps.pty_manager.get_session(terminal_id, pty_id)
        if live is None or live.info.status == "exited":
            deps.store.update_terminal(terminal_id, status="exited")
            _publish_terminals_changed(session_id, terminal_id, "exited")
            return
        await asyncio.sleep(0.4)


async def _wait_until_exited(pty_manager: Any, terminal_id: str, timeout: float) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        rows = pty_manager.list(terminal_id)
        if not rows or rows[0].status == "exited":
            return True
        live = pty_manager.get_session(terminal_id, rows[0].id) if rows else None
        if live is not None and live.info.status == "exited":
            return True
        await asyncio.sleep(0.08)
    return False


async def _run_command_async(
    *,
    session_id: str,
    command: str,
    cwd: str,
    timeout: float,
    background: bool,
    title: str | None,
) -> dict[str, Any]:
    deps = _deps
    store = deps.store
    pty_manager = deps.pty_manager
    chat = store.get_session(session_id)
    project_id = getattr(chat, "project_id", None) if chat is not None else None
    terminal = store.create_terminal(
        title=title or _clip_title(command),
        project_id=project_id,
        workspace_path=cwd,
        origin_chat_id=session_id,
        slot_key=f"agent:{session_id}",
    )
    store.update_terminal(terminal.id, status="running", title_source="auto")
    info = await pty_manager.create(
        session_id=terminal.id,
        cwd=cwd,
        title=terminal.title,
        command=command,
        read_only=True,
    )
    from agent_server.session_event_bus import session_event_bus

    session_event_bus.publish(
        "ui.command",
        {
            "action": "open_agent_terminal",
            "sessionId": session_id,
            "terminalId": terminal.id,
            "command": command,
            "background": background,
        },
    )
    if background:
        await asyncio.sleep(BACKGROUND_SETTLE_S)
        live = pty_manager.get_session(terminal.id, info.id)
        output = plain_terminal_text(live.output_log if live is not None else b"")
        still_running = bool(live and live.info.status != "exited")
        if not still_running:
            store.update_terminal(terminal.id, status="exited")
            _publish_terminals_changed(session_id, terminal.id, "exited")
        else:
            asyncio.create_task(
                _mark_exited_when_done(session_id, terminal.id, info.id)
            )
        exit_code = None if still_running else (live.info.exit_code if live else 0)
        return {
            "terminal_id": terminal.id,
            "background": True,
            "running": still_running,
            "exit_code": exit_code,
            "stdout": output[-10000:],
            "stderr": "",
        }

    finished = await _wait_until_exited(pty_manager, terminal.id, timeout)
    live = pty_manager.get_session(terminal.id, info.id)
    output = plain_terminal_text(live.output_log if live is not None else b"")
    if not finished:
        try:
            await pty_manager.remove(terminal.id, info.id)
        except Exception:  # noqa: BLE001
            pass
        store.update_terminal(terminal.id, status="exited")
        _publish_terminals_changed(session_id, terminal.id, "exited")
        return {
            "terminal_id": terminal.id,
            "background": False,
            "running": False,
            "exit_code": -1,
            "stdout": output[-10000:],
            "stderr": "",
            "error": "timeout",
        }
    store.update_terminal(terminal.id, status="exited")
    _publish_terminals_changed(session_id, terminal.id, "exited")
    exit_code = live.info.exit_code if live is not None and live.info.exit_code is not None else 0
    return {
        "terminal_id": terminal.id,
        "background": False,
        "running": False,
        "exit_code": exit_code,
        "stdout": output[-10000:],
        "stderr": "",
    }


def run_agent_command(
    *,
    session: Any,
    command: str,
    cwd: str,
    timeout: float,
    background: bool | None = None,
    title: str | None = None,
) -> dict[str, Any] | None:
    """Run ``command`` in a terminal tab. ``None`` means use the plain shell path."""
    if not can_run_in_terminal(session):
        return None
    session_id = _session_id_from(session)
    if not session_id:
        return None
    wants_background = command_is_background(command, background)
    cleaned = strip_background_marker(command) if wants_background else command
    deps = _deps
    wait = BACKGROUND_SETTLE_S + 8 if wants_background else float(timeout) + 8
    try:
        return deps.pty_manager.run_sync(
            _run_command_async(
                session_id=session_id,
                command=cleaned,
                cwd=cwd,
                timeout=float(timeout),
                background=wants_background,
                title=title,
            ),
            timeout=wait,
        )
    except Exception:
        return None
