"""Drive Codex through ``codex app-server`` JSON-RPC over stdio."""

from __future__ import annotations

import asyncio
import logging
import shutil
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

logger = logging.getLogger(__name__)

_APPROVAL_METHODS = {
    "item/commandExecution/requestApproval",
    "item/fileChange/requestApproval",
    "item/permissions/requestApproval",
}


def _sandbox_for(mode: str) -> str:
    if mode == "full-access":
        return "danger-full-access"
    if mode == "auto-accept-edits":
        return "workspace-write"
    return "read-only"


def _approval_policy(mode: str) -> str:
    if mode == "full-access":
        return "never"
    if mode in {"auto", "auto-accept-edits"}:
        return "on-request"
    return "untrusted"


class CodexDriver:
    id = "codex"

    def __init__(self, binary: str | None = None) -> None:
        self.binary = binary or shutil.which("codex") or "codex"
        self._rpc: JsonRpcProcess | None = None
        self._queue: asyncio.Queue[TurnItem | ApprovalRequest | None] = asyncio.Queue()
        self._items: dict[str, TurnItem] = {}
        self._approvals: dict[str, asyncio.Future[ApprovalDecision]] = {}
        self._turn_done = asyncio.Event()
        self._assistant = ""

    async def account_status(self) -> AccountStatus:
        path = shutil.which(self.binary) if self.binary == "codex" else self.binary
        installed = bool(path) or bool(shutil.which("codex"))
        if not installed:
            return AccountStatus(driver=self.id, installed=False, signed_in=False)
        rpc = await self._ensure_rpc()
        try:
            account = await rpc.request("account/read", {"refreshToken": False})
        except Exception as exc:  # noqa: BLE001
            return AccountStatus(
                driver=self.id,
                installed=True,
                signed_in=False,
                detail=str(exc),
            )
        account = account or {}
        email = None
        plan = None
        signed_in = False
        if isinstance(account, dict):
            email = account.get("email") or (account.get("account") or {}).get("email")
            plan = (
                account.get("planType")
                or account.get("plan")
                or (account.get("account") or {}).get("planType")
            )
            signed_in = bool(account.get("account") or account.get("email") or plan)
        plan_label = _plan_label(plan)
        return AccountStatus(
            driver=self.id,
            installed=True,
            signed_in=signed_in,
            plan_label=plan_label,
            email=str(email) if email else None,
        )

    async def usage_limits(self) -> list[UsageWindow]:
        rpc = await self._ensure_rpc()
        try:
            raw = await rpc.request(
                "account/rateLimits/read",
                {"excludeResetCreditDetails": True, "supportsLunaReserve": False},
            )
        except Exception:  # noqa: BLE001
            return []
        return _parse_limits(raw)

    async def list_models(self) -> list[ModelOption]:
        rpc = await self._ensure_rpc()
        try:
            raw = await rpc.request("model/list", {})
        except Exception:  # noqa: BLE001
            return []
        models = []
        rows = raw.get("data") if isinstance(raw, dict) else raw
        if not isinstance(rows, list):
            rows = (raw or {}).get("models") if isinstance(raw, dict) else []
        for row in rows or []:
            if not isinstance(row, dict):
                continue
            mid = str(row.get("id") or row.get("model") or "")
            if not mid:
                continue
            efforts = row.get("supportedReasoningEfforts") or row.get("efforts") or []
            options = []
            if efforts:
                options.append(
                    {
                        "id": "effort",
                        "role": "reasoning",
                        "kind": "select",
                        "choices": list(efforts),
                    }
                )
            models.append(
                ModelOption(
                    id=mid,
                    label=str(row.get("displayName") or row.get("label") or mid),
                    description=str(row.get("description") or ""),
                    options=options,
                )
            )
        return models

    async def start(self, handle: DriverSession) -> DriverSession:
        rpc = await self._ensure_rpc()
        result = await rpc.request(
            "thread/start",
            {
                "cwd": handle.cwd,
                "model": handle.model,
                "approvalPolicy": _approval_policy(handle.runtime_mode),
                "sandbox": _sandbox_for(handle.runtime_mode),
            },
        )
        thread = (result or {}).get("thread") if isinstance(result, dict) else None
        thread_id = None
        if isinstance(thread, dict):
            thread_id = thread.get("id")
        if not thread_id and isinstance(result, dict):
            thread_id = result.get("threadId") or result.get("id")
        handle.native_thread_id = str(thread_id) if thread_id else handle.native_thread_id
        return handle

    async def resume(self, handle: DriverSession) -> DriverSession:
        if not handle.native_thread_id:
            return await self.start(handle)
        rpc = await self._ensure_rpc()
        try:
            await rpc.request("thread/resume", {"threadId": handle.native_thread_id})
        except Exception:  # noqa: BLE001
            return await self.start(handle)
        return handle

    async def send_turn(
        self, handle: DriverSession, text: str
    ) -> AsyncIterator[TurnItem | ApprovalRequest]:
        if not handle.native_thread_id:
            await self.start(handle)
        rpc = await self._ensure_rpc()
        self._turn_done = asyncio.Event()
        self._assistant = ""
        result = await rpc.request(
            "turn/start",
            {
                "threadId": handle.native_thread_id,
                "cwd": handle.cwd,
                "input": [{"type": "text", "text": text}],
                "approvalPolicy": _approval_policy(handle.runtime_mode),
            },
        )
        turn = (result or {}).get("turn") if isinstance(result, dict) else None
        if isinstance(turn, dict):
            handle.native_turn_id = str(turn.get("id") or "")
        elif isinstance(result, dict):
            handle.native_turn_id = str(result.get("turnId") or "")
        while True:
            getter = asyncio.create_task(self._queue.get())
            done = asyncio.create_task(self._turn_done.wait())
            finished, pending = await asyncio.wait(
                {getter, done}, return_when=asyncio.FIRST_COMPLETED
            )
            for task in pending:
                task.cancel()
            if getter in finished:
                item = getter.result()
                if item is None:
                    break
                yield item
            elif self._queue.empty():
                break
        if self._assistant.strip():
            yield TurnItem(
                id=f"msg-{handle.native_turn_id or 'turn'}",
                kind="message",
                status="completed",
                text=self._assistant.strip(),
            )

    async def steer(self, handle: DriverSession, text: str) -> None:
        if not handle.native_thread_id or not handle.native_turn_id:
            return
        rpc = await self._ensure_rpc()
        await rpc.request(
            "turn/steer",
            {
                "threadId": handle.native_thread_id,
                "expectedTurnId": handle.native_turn_id,
                "input": [{"type": "text", "text": text}],
            },
        )

    async def interrupt(self, handle: DriverSession) -> None:
        if not handle.native_thread_id or not handle.native_turn_id:
            self._turn_done.set()
            return
        rpc = await self._ensure_rpc()
        try:
            await rpc.request(
                "turn/interrupt",
                {"threadId": handle.native_thread_id, "turnId": handle.native_turn_id},
            )
        finally:
            self._turn_done.set()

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

    async def _ensure_rpc(self) -> JsonRpcProcess:
        if self._rpc is not None:
            return self._rpc
        rpc = JsonRpcProcess(
            [self.binary, "app-server"],
            on_request=self._on_request,
            on_notify=self._on_notify,
        )
        await rpc.start()
        await rpc.request(
            "initialize",
            {"clientInfo": {"name": "sandwalk", "version": "0.1.24"}},
        )
        await rpc.notify("initialized", {})
        self._rpc = rpc
        return rpc

    async def _on_request(self, method: str, params: dict[str, Any]) -> Any:
        if method not in _APPROVAL_METHODS and "requestApproval" not in method:
            return {}
        approval_id = str(params.get("approvalId") or params.get("itemId") or method)
        item_id = str(params.get("itemId") or approval_id)
        req = ApprovalRequest(
            id=approval_id,
            item_id=item_id,
            kind="command" if "command" in method else "file_change",
            command=params.get("command"),
            reason=params.get("reason"),
            cwd=params.get("cwd") if isinstance(params.get("cwd"), str) else None,
        )
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[ApprovalDecision] = loop.create_future()
        self._approvals[approval_id] = fut
        await self._queue.put(req)
        decision = await fut
        self._approvals.pop(approval_id, None)
        mapped = {
            "accept": "accept",
            "acceptForSession": "acceptForSession",
            "decline": "decline",
            "cancel": "cancel",
        }.get(decision, "decline")
        return {"decision": mapped}

    async def _on_notify(self, method: str, params: dict[str, Any]) -> None:
        if method == "item/started":
            item = _item_from_codex(params.get("item") or params, status="running")
            self._items[item.id] = item
            await self._queue.put(item)
            return
        if method == "item/completed":
            item = _item_from_codex(params.get("item") or params, status="completed")
            self._items[item.id] = item
            if item.kind == "message" and item.text:
                self._assistant = item.text
            await self._queue.put(item)
            return
        if method == "item/commandExecution/outputDelta":
            item_id = str(params.get("itemId") or "")
            delta = str(params.get("delta") or params.get("output") or "")
            current = self._items.get(item_id)
            if current is not None:
                current.output += delta
                current.status = "running"
                await self._queue.put(current)
            return
        if method in {"item/agentMessage/delta", "item/reasoning/textDelta"}:
            delta = str(params.get("delta") or params.get("text") or "")
            if method.startswith("item/agentMessage"):
                self._assistant += delta
            await self._queue.put(
                TurnItem(
                    id=str(params.get("itemId") or "delta"),
                    kind="reasoning" if "reasoning" in method else "message",
                    status="running",
                    text=delta,
                )
            )
            return
        if method in {"turn/completed", "turn/failed"}:
            self._turn_done.set()
            await self._queue.put(None)


def _item_from_codex(raw: dict[str, Any], *, status: str) -> TurnItem:
    item_type = str(raw.get("type") or raw.get("kind") or "tool")
    item_id = str(raw.get("id") or raw.get("itemId") or item_type)
    kind = "tool"
    title = item_type
    text = ""
    command = None
    path = None
    output = ""
    if item_type in {"agentMessage", "message"}:
        kind = "message"
        text = str(raw.get("text") or raw.get("content") or "")
        title = "Message"
    elif item_type in {"reasoning", "agentReasoning"}:
        kind = "reasoning"
        text = str(raw.get("text") or raw.get("summary") or "")
        title = "Reasoning"
    elif item_type in {"commandExecution", "command"}:
        kind = "command"
        command = str(raw.get("command") or "")
        output = str(raw.get("aggregatedOutput") or raw.get("output") or "")
        title = command or "Command"
    elif item_type in {"fileChange", "file_change"}:
        kind = "file_change"
        path = raw.get("path")
        title = str(path or "File change")
    return TurnItem(
        id=item_id,
        kind=kind,  # type: ignore[arg-type]
        status=status,  # type: ignore[arg-type]
        title=title,
        text=text,
        command=command,
        output=output,
        path=str(path) if path else None,
        tool_name=item_type,
        arguments=raw,
    )


def _plan_label(plan: Any) -> str | None:
    if not plan:
        return None
    raw = str(plan).strip()
    mapping = {
        "plus": "ChatGPT Plus Subscription",
        "pro": "ChatGPT Pro Subscription",
        "team": "ChatGPT Team Subscription",
        "enterprise": "ChatGPT Enterprise Subscription",
        "free": "ChatGPT Free",
    }
    return mapping.get(raw.lower(), f"ChatGPT {raw} Subscription")


def _parse_limits(raw: Any) -> list[UsageWindow]:
    if not isinstance(raw, dict):
        return []
    windows: list[UsageWindow] = []
    for key, label in (
        ("primary", "Session"),
        ("secondary", "Weekly"),
        ("fiveHour", "Session"),
        ("weekly", "Weekly"),
    ):
        block = raw.get(key)
        if not isinstance(block, dict):
            continue
        used = block.get("usedPercent")
        if used is None and block.get("used") is not None and block.get("limit"):
            try:
                used = 100.0 * float(block["used"]) / float(block["limit"])
            except (TypeError, ValueError, ZeroDivisionError):
                used = None
        windows.append(
            UsageWindow(
                label=label,
                used_percent=float(used) if used is not None else None,
                resets_at=block.get("resetsAt") or block.get("resetAt"),
            )
        )
    return windows
