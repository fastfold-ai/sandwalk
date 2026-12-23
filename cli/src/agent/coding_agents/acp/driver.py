"""Generic Agent Client Protocol driver.

Speaks ACP JSON-RPC to a configured command (Antigravity, Kiro, fx, OpenCode,
or any local ACP agent). The command is taken from ``handle.extra['acpArgv']``
or the ``SANDWALK_ACP_COMMAND`` environment variable.
"""

from __future__ import annotations

import asyncio
import os
import shlex
from collections.abc import AsyncIterator
from typing import Any

from agent.coding_agents.base import DriverSession
from agent.coding_agents.events import (
    AccountStatus,
    ApprovalDecision,
    ApprovalRequest,
    ModelOption,
    TurnItem,
    UsageWindow,
)
from agent.coding_agents.jsonrpc import JsonRpcProcess


class AcpDriver:
    id = "acp"

    def __init__(self) -> None:
        self._rpc: JsonRpcProcess | None = None
        self._queue: asyncio.Queue[TurnItem | ApprovalRequest | None] = asyncio.Queue()
        self._done = asyncio.Event()
        self._approvals: dict[str, asyncio.Future[ApprovalDecision]] = {}

    async def account_status(self) -> AccountStatus:
        argv = _argv({})
        return AccountStatus(
            driver=self.id,
            installed=bool(argv),
            signed_in=bool(argv),
            detail=None if argv else "Set SANDWALK_ACP_COMMAND to an ACP agent.",
        )

    async def usage_limits(self) -> list[UsageWindow]:
        return []

    async def list_models(self) -> list[ModelOption]:
        return []

    async def start(self, handle: DriverSession) -> DriverSession:
        argv = _argv(handle.extra)
        if not argv:
            raise RuntimeError("No ACP command configured")
        rpc = JsonRpcProcess(argv, cwd=handle.cwd, on_request=self._on_request, on_notify=self._on_notify)
        await rpc.start()
        await rpc.request(
            "initialize",
            {
                "protocolVersion": 1,
                "clientInfo": {"name": "sandwalk", "version": "0.1.24"},
                "capabilities": {},
            },
        )
        result = await rpc.request(
            "session/new",
            {"cwd": handle.cwd, "mcpServers": []},
        )
        handle.native_thread_id = str((result or {}).get("sessionId") or "")
        self._rpc = rpc
        return handle

    async def resume(self, handle: DriverSession) -> DriverSession:
        if self._rpc is None:
            return await self.start(handle)
        return handle

    async def send_turn(
        self, handle: DriverSession, text: str
    ) -> AsyncIterator[TurnItem | ApprovalRequest]:
        if self._rpc is None:
            await self.start(handle)
        assert self._rpc is not None
        self._done = asyncio.Event()
        prompt = asyncio.create_task(
            self._rpc.request(
                "session/prompt",
                {
                    "sessionId": handle.native_thread_id,
                    "prompt": [{"type": "text", "text": text}],
                },
            )
        )
        while True:
            getter = asyncio.create_task(self._queue.get())
            finished, pending = await asyncio.wait(
                {getter, prompt}, return_when=asyncio.FIRST_COMPLETED
            )
            if getter in finished:
                item = getter.result()
                if item is None:
                    break
                yield item
            if prompt in finished:
                for task in pending:
                    task.cancel()
                result = prompt.result()
                text_out = ""
                if isinstance(result, dict):
                    text_out = str(result.get("text") or "")
                if text_out:
                    yield TurnItem(
                        id="acp-final",
                        kind="message",
                        status="completed",
                        text=text_out,
                    )
                break

    async def steer(self, handle: DriverSession, text: str) -> None:
        handle.extra["steer"] = text

    async def interrupt(self, handle: DriverSession) -> None:
        if self._rpc is not None and handle.native_thread_id:
            try:
                await self._rpc.notify("session/cancel", {"sessionId": handle.native_thread_id})
            except Exception:  # noqa: BLE001
                pass
        self._done.set()

    async def resolve_approval(
        self, handle: DriverSession, approval_id: str, decision: ApprovalDecision
    ) -> None:
        fut = self._approvals.get(approval_id)
        if fut is not None and not fut.done():
            fut.set_result(decision)

    async def close(self, handle: DriverSession) -> None:
        if self._rpc is not None:
            await self._rpc.close()
            self._rpc = None

    async def _on_request(self, method: str, params: dict[str, Any]) -> Any:
        if "permission" not in method and "approval" not in method:
            return {}
        approval_id = str(params.get("id") or method)
        req = ApprovalRequest(
            id=approval_id,
            item_id=approval_id,
            kind="command",
            command=str(params.get("command") or params.get("title") or ""),
            reason=str(params.get("reason") or ""),
        )
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[ApprovalDecision] = loop.create_future()
        self._approvals[approval_id] = fut
        await self._queue.put(req)
        decision = await fut
        return {"outcome": "approved" if decision.startswith("accept") else "denied"}

    async def _on_notify(self, method: str, params: dict[str, Any]) -> None:
        if method != "session/update":
            return
        update = params.get("update") if isinstance(params.get("update"), dict) else params
        kind = str(update.get("sessionUpdate") or update.get("type") or "")
        if kind in {"agent_message_chunk", "agentMessage"}:
            text = str((update.get("content") or {}).get("text") or update.get("text") or "")
            await self._queue.put(
                TurnItem(id="acp-delta", kind="message", status="running", text=text)
            )
        elif kind in {"tool_call", "toolCall"}:
            await self._queue.put(
                TurnItem(
                    id=str(update.get("toolCallId") or "tool"),
                    kind="tool",
                    status="running",
                    title=str(update.get("title") or "Tool"),
                    tool_name=str(update.get("title") or "tool"),
                )
            )


def _argv(extra: dict[str, Any]) -> list[str]:
    raw = extra.get("acpArgv") or os.environ.get("SANDWALK_ACP_COMMAND") or ""
    if isinstance(raw, list):
        return [str(part) for part in raw]
    text = str(raw).strip()
    return shlex.split(text) if text else []
