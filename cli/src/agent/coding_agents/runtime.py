"""Run a coding-agent turn and write normalized events into the session log."""

from __future__ import annotations

import asyncio
import logging
import uuid
from typing import Any

from agent.coding_agents.base import DriverSession
from agent.coding_agents.events import ApprovalDecision, ApprovalRequest, TurnItem
from agent.coding_agents.flag import coding_features_enabled
from agent.coding_agents.registry import get_driver

logger = logging.getLogger(__name__)

_HANDLES: dict[str, DriverSession] = {}
_APPROVALS: dict[str, asyncio.Future[ApprovalDecision]] = {}
_DRIVERS_LIVE: dict[str, Any] = {}


def session_uses_coding_driver(session: Any) -> bool:
    if not coding_features_enabled():
        return False
    driver = getattr(session, "driver", None)
    return driver in {"codex", "claude", "acp", "fake"}


async def run_coding_turn(
    *,
    store: Any,
    session_id: str,
    run_id: str,
    content: str,
) -> None:
    session = store.get_session(session_id)
    if session is None:
        raise KeyError(session_id)
    driver_id = str(session.driver)
    driver = get_driver(driver_id)
    _DRIVERS_LIVE[session_id] = driver
    cwd = session.worktree_path or session.workspace_path or "."
    handle = _HANDLES.get(session_id)
    if handle is None:
        handle = DriverSession(
            session_id=session_id,
            driver=driver_id,
            cwd=cwd,
            model=session.model,
            runtime_mode=session.runtime_mode or "auto-accept-edits",
        )
        handle = await driver.start(handle)
        _HANDLES[session_id] = handle
    else:
        handle.cwd = cwd
        handle = await driver.resume(handle)
        _HANDLES[session_id] = handle

    assistant_parts: list[str] = []
    try:
        async for event in driver.send_turn(handle, content):
            if isinstance(event, ApprovalRequest):
                await _await_approval(store, session_id, run_id, driver, handle, event)
                continue
            _emit_item(store, session_id, run_id, event)
            if event.kind == "message" and event.status == "completed" and event.text:
                assistant_parts.append(event.text)
        text = "\n\n".join(part for part in assistant_parts if part).strip()
        if text:
            message = store.add_message(session_id=session_id, role="assistant", content=text)
            store.append_event(
                session_id=session_id,
                run_id=run_id,
                event_type="assistant.message",
                payload={"messageId": message.id, "content": text},
            )
        store.set_session_status(session_id, "idle")
        store.append_event(
            session_id=session_id,
            run_id=run_id,
            event_type="run.completed",
            payload={},
        )
        _checkpoint_after_turn(session, run_id)
    except asyncio.CancelledError:
        store.set_session_status(session_id, "interrupted")
        store.append_event(
            session_id=session_id,
            run_id=run_id,
            event_type="run.interrupted",
            payload={},
        )
        raise
    except Exception as exc:  # noqa: BLE001
        logger.exception("coding turn failed")
        store.set_session_status(session_id, "error")
        store.append_event(
            session_id=session_id,
            run_id=run_id,
            event_type="run.failed",
            payload={"error": str(exc)},
        )


async def interrupt_coding_turn(session_id: str) -> bool:
    handle = _HANDLES.get(session_id)
    driver = _DRIVERS_LIVE.get(session_id)
    if handle is None or driver is None:
        return False
    await driver.interrupt(handle)
    fut = _APPROVALS.get(session_id)
    if fut is not None and not fut.done():
        fut.set_result("cancel")
    return True


def resolve_coding_approval(session_id: str, approval_id: str, decision: ApprovalDecision) -> bool:
    fut = _APPROVALS.get(f"{session_id}:{approval_id}")
    if fut is None or fut.done():
        return False
    fut.set_result(decision)
    return True


async def _await_approval(
    store: Any,
    session_id: str,
    run_id: str,
    driver: Any,
    handle: DriverSession,
    request: ApprovalRequest,
) -> None:
    store.set_session_status(session_id, "awaiting_approval")
    store.append_event(
        session_id=session_id,
        run_id=run_id,
        event_type="run.awaiting_approval",
        payload=request.to_payload(),
    )
    store.append_event(
        session_id=session_id,
        run_id=run_id,
        event_type="coding.approval",
        payload=request.to_payload(),
    )
    loop = asyncio.get_running_loop()
    fut: asyncio.Future[ApprovalDecision] = loop.create_future()
    _APPROVALS[f"{session_id}:{request.id}"] = fut
    decision = await fut
    _APPROVALS.pop(f"{session_id}:{request.id}", None)
    await driver.resolve_approval(handle, request.id, decision)
    store.append_event(
        session_id=session_id,
        run_id=run_id,
        event_type="run.approval_resolved",
        payload={"approvalId": request.id, "decision": decision},
    )
    store.set_session_status(session_id, "running")
    if decision in {"decline", "cancel"}:
        raise RuntimeError("Approval declined")


def _emit_item(store: Any, session_id: str, run_id: str, item: TurnItem) -> None:
    store.append_event(
        session_id=session_id,
        run_id=run_id,
        event_type="coding.item",
        payload=item.to_payload(),
    )
    if item.kind == "message" and item.status == "running" and item.text:
        store.append_event(
            session_id=session_id,
            run_id=run_id,
            event_type="assistant.delta",
            payload={"text": item.text},
        )
        return
    if item.kind in {"command", "file_change", "tool", "reasoning"}:
        name = item.tool_name or item.kind
        if item.status in {"pending", "running"} and item.id:
            store.append_event(
                session_id=session_id,
                run_id=run_id,
                event_type="tool.started",
                payload={
                    "toolCallId": item.id,
                    "name": name,
                    "arguments": {
                        "command": item.command,
                        "path": item.path,
                        "title": item.title,
                    },
                },
            )
        if item.status in {"completed", "error", "declined"}:
            store.append_event(
                session_id=session_id,
                run_id=run_id,
                event_type="tool.completed",
                payload={
                    "toolCallId": item.id,
                    "name": name,
                    "output": item.output or item.diff or item.text or item.error or "",
                    "isError": item.status in {"error", "declined"},
                },
            )


def _checkpoint_after_turn(session: Any, run_id: str) -> None:
    cwd = getattr(session, "worktree_path", None) or getattr(session, "workspace_path", None)
    if not cwd:
        return
    try:
        from agent_server.git_service.checkpoints import capture_checkpoint

        capture_checkpoint(cwd, session_id=session.id, run_id=run_id)
    except Exception:  # noqa: BLE001
        logger.debug("checkpoint capture skipped", exc_info=True)


def new_run_id() -> str:
    return str(uuid.uuid4())
