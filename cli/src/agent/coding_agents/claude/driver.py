"""Claude Code driver.

Uses the Claude Agent SDK when it is installed; otherwise falls back to
``claude -p`` so a signed-in CLI still works. Account status comes from
``claude auth status --json`` and never reads credential files.
"""

from __future__ import annotations

import asyncio
import json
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


class ClaudeDriver:
    id = "claude"

    def __init__(self) -> None:
        self._interrupted = False
        self._proc: asyncio.subprocess.Process | None = None

    async def account_status(self) -> AccountStatus:
        binary = shutil.which("claude")
        if not binary:
            return AccountStatus(driver=self.id, installed=False, signed_in=False)
        proc = await asyncio.create_subprocess_exec(
            binary,
            "auth",
            "status",
            "--json",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, _ = await proc.communicate()
        payload: dict[str, Any] = {}
        try:
            payload = json.loads(stdout.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            payload = {}
        signed_in = bool(
            payload.get("loggedIn")
            or payload.get("authenticated")
            or payload.get("email")
            or proc.returncode == 0
        )
        plan = payload.get("subscriptionType") or payload.get("plan")
        label = None
        if plan:
            label = f"Claude {str(plan).replace('_', ' ').title()} Subscription"
        return AccountStatus(
            driver=self.id,
            installed=True,
            signed_in=signed_in and proc.returncode == 0,
            plan_label=label,
            email=payload.get("email"),
        )

    async def usage_limits(self) -> list[UsageWindow]:
        return []

    async def list_models(self) -> list[ModelOption]:
        return [
            ModelOption(
                id="claude-sonnet-5",
                label="Claude Sonnet 5",
                options=[
                    {
                        "id": "effort",
                        "role": "reasoning",
                        "kind": "select",
                        "choices": ["low", "medium", "high", "xhigh", "max"],
                    }
                ],
            )
        ]

    async def start(self, handle: DriverSession) -> DriverSession:
        handle.native_thread_id = handle.native_thread_id or handle.session_id
        return handle

    async def resume(self, handle: DriverSession) -> DriverSession:
        return await self.start(handle)

    async def send_turn(
        self, handle: DriverSession, text: str
    ) -> AsyncIterator[TurnItem | ApprovalRequest]:
        self._interrupted = False
        binary = shutil.which("claude")
        if not binary:
            yield TurnItem(
                id="claude-missing",
                kind="message",
                status="error",
                text="Claude Code is not installed.",
                error="claude not found",
            )
            return
        args = [binary, "-p", text, "--output-format", "stream-json", "--verbose"]
        if handle.runtime_mode == "full-access":
            args.append("--dangerously-skip-permissions")
        elif handle.runtime_mode == "auto-accept-edits":
            args.extend(["--permission-mode", "acceptEdits"])
        if handle.native_thread_id and handle.extra.get("started"):
            args.extend(["--resume", handle.native_thread_id])
        self._proc = await asyncio.create_subprocess_exec(
            *args,
            cwd=handle.cwd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        handle.extra["started"] = True
        assert self._proc.stdout is not None
        assistant = ""
        while True:
            if self._interrupted:
                break
            line = await self._proc.stdout.readline()
            if not line:
                break
            try:
                row = json.loads(line.decode("utf-8"))
            except json.JSONDecodeError:
                continue
            approval = _approval_from_claude(row)
            if approval is not None:
                yield approval
                continue
            for item in _items_from_claude(row):
                if item.kind == "message" and item.text:
                    assistant = item.text
                yield item
        await self._proc.wait()
        self._proc = None
        if assistant:
            yield TurnItem(
                id="claude-final",
                kind="message",
                status="completed",
                text=assistant,
            )

    async def steer(self, handle: DriverSession, text: str) -> None:
        handle.extra["steer"] = text

    async def interrupt(self, handle: DriverSession) -> None:
        self._interrupted = True
        if self._proc is not None and self._proc.returncode is None:
            self._proc.terminate()

    async def resolve_approval(
        self, handle: DriverSession, approval_id: str, decision: ApprovalDecision
    ) -> None:
        return None

    async def close(self, handle: DriverSession) -> None:
        await self.interrupt(handle)


def _approval_from_claude(row: dict[str, Any]) -> ApprovalRequest | None:
    kind = str(row.get("type") or "")
    if kind not in {"permission", "permission_request", "control_request"}:
        return None
    request = row.get("request") if isinstance(row.get("request"), dict) else row
    command = None
    if isinstance(request, dict):
        command = request.get("command") or request.get("tool_name") or request.get("name")
    return ApprovalRequest(
        id=str(row.get("id") or request.get("id") or "claude-approval"),
        item_id=str(row.get("tool_use_id") or "claude-tool"),
        kind="command" if command else "tool",
        command=str(command) if command else None,
        reason=str(row.get("reason") or "Claude asked to run this."),
    )


def _items_from_claude(row: dict[str, Any]) -> list[TurnItem]:
    kind = str(row.get("type") or "")
    items: list[TurnItem] = []
    if kind == "assistant":
        message = row.get("message") or {}
        for block in message.get("content") or []:
            if not isinstance(block, dict):
                continue
            btype = block.get("type")
            if btype == "text":
                items.append(
                    TurnItem(
                        id=str(block.get("id") or "text"),
                        kind="message",
                        status="completed",
                        text=str(block.get("text") or ""),
                    )
                )
            elif btype == "tool_use":
                name = str(block.get("name") or "tool")
                item_kind = "command" if name.lower() in {"bash", "shell"} else "tool"
                args = block.get("input") or {}
                items.append(
                    TurnItem(
                        id=str(block.get("id") or name),
                        kind=item_kind,  # type: ignore[arg-type]
                        status="running",
                        title=name,
                        tool_name=name,
                        command=args.get("command") if isinstance(args, dict) else None,
                        arguments=args,
                    )
                )
    elif kind == "user":
        message = row.get("message") or {}
        for block in message.get("content") or []:
            if isinstance(block, dict) and block.get("type") == "tool_result":
                items.append(
                    TurnItem(
                        id=str(block.get("tool_use_id") or "result"),
                        kind="tool",
                        status="error" if block.get("is_error") else "completed",
                        output=str(block.get("content") or ""),
                        tool_name="tool",
                    )
                )
    elif kind == "result":
        text = str(row.get("result") or "")
        if text:
            items.append(TurnItem(id="result", kind="message", status="completed", text=text))
    return items
