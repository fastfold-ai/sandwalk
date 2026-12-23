"""Replay a recorded coding-agent session. Used by tests and the UI harness."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from pathlib import Path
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

FIXTURE_DIR = Path(__file__).resolve().parent / "fixtures"


def load_recording(name: str) -> list[dict[str, Any]]:
    path = FIXTURE_DIR / name
    rows: list[dict[str, Any]] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            rows.append(json.loads(line))
    return rows


class FakeDriver:
    id = "fake"

    def __init__(self, recording: str = "codex_turn.jsonl") -> None:
        self.recording = recording
        self._pending: dict[str, ApprovalRequest] = {}
        self._decisions: dict[str, ApprovalDecision] = {}

    async def account_status(self) -> AccountStatus:
        return AccountStatus(
            driver=self.id,
            installed=True,
            signed_in=True,
            plan_label="Recorded session",
        )

    async def usage_limits(self) -> list[UsageWindow]:
        return [UsageWindow(label="Session", used_percent=12.0)]

    async def list_models(self) -> list[ModelOption]:
        return [
            ModelOption(
                id="fake-coder",
                label="Fake Coder",
                options=[
                    {
                        "id": "effort",
                        "role": "reasoning",
                        "kind": "select",
                        "choices": ["low", "medium", "high"],
                    }
                ],
            )
        ]

    async def start(self, handle: DriverSession) -> DriverSession:
        handle.native_thread_id = handle.native_thread_id or f"fake-{handle.session_id}"
        return handle

    async def resume(self, handle: DriverSession) -> DriverSession:
        return await self.start(handle)

    async def send_turn(
        self, handle: DriverSession, text: str
    ) -> AsyncIterator[TurnItem | ApprovalRequest]:
        handle.native_turn_id = "fake-turn"
        for row in load_recording(self.recording):
            kind = row.get("type")
            if kind == "approval":
                req = ApprovalRequest(
                    id=str(row["id"]),
                    item_id=str(row.get("itemId") or row["id"]),
                    kind=str(row.get("kind") or "command"),
                    command=row.get("command"),
                    reason=row.get("reason"),
                    cwd=handle.cwd,
                )
                self._pending[req.id] = req
                yield req
                for _ in range(500):
                    if req.id in self._decisions:
                        break
                    await asyncio.sleep(0.01)
                decision = self._decisions.get(req.id, "decline")
                if decision in {"decline", "cancel"}:
                    yield TurnItem(
                        id=req.item_id,
                        kind="command",
                        status="declined",
                        title="Command declined",
                        command=req.command,
                    )
                    return
                continue
            item = TurnItem(
                id=str(row.get("id") or "item"),
                kind=row.get("kind") or "message",
                status=row.get("status") or "completed",
                title=str(row.get("title") or ""),
                text=str(row.get("text") or ""),
                command=row.get("command"),
                output=str(row.get("output") or ""),
                path=row.get("path"),
                diff=row.get("diff"),
                tool_name=row.get("toolName"),
            )
            if item.kind == "message" and not item.text:
                item.text = text
            yield item

    async def steer(self, handle: DriverSession, text: str) -> None:
        handle.extra["steer"] = text

    async def interrupt(self, handle: DriverSession) -> None:
        handle.extra["interrupted"] = True

    async def resolve_approval(
        self, handle: DriverSession, approval_id: str, decision: ApprovalDecision
    ) -> None:
        self._decisions[approval_id] = decision
        self._pending.pop(approval_id, None)

    async def close(self, handle: DriverSession) -> None:
        handle.extra["closed"] = True
