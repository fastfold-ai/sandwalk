"""Adapter that presents the built-in Sandwalk agent as a coding driver.

The built-in runtime still executes the turn. This adapter exists so worktrees,
checkpoints, permission mode and the coding UI can treat it like Codex/Claude.
``send_turn`` is not used for execution; the lifecycle mixin keeps calling the
existing runner when ``driver == "builtin"``.
"""

from __future__ import annotations

from collections.abc import AsyncIterator

from agent.coding_agents.base import DriverSession
from agent.coding_agents.events import (
    AccountStatus,
    ApprovalDecision,
    ApprovalRequest,
    ModelOption,
    TurnItem,
    UsageWindow,
)


class BuiltinDriver:
    id = "builtin"

    async def account_status(self) -> AccountStatus:
        return AccountStatus(
            driver=self.id,
            installed=True,
            signed_in=True,
            plan_label="Sandwalk",
        )

    async def usage_limits(self) -> list[UsageWindow]:
        return []

    async def list_models(self) -> list[ModelOption]:
        return []

    async def start(self, handle: DriverSession) -> DriverSession:
        return handle

    async def resume(self, handle: DriverSession) -> DriverSession:
        return handle

    async def send_turn(
        self, handle: DriverSession, text: str
    ) -> AsyncIterator[TurnItem | ApprovalRequest]:
        if False:  # pragma: no cover - protocol placeholder
            yield TurnItem(id="noop", kind="message")
        return

    async def steer(self, handle: DriverSession, text: str) -> None:
        return None

    async def interrupt(self, handle: DriverSession) -> None:
        return None

    async def resolve_approval(
        self, handle: DriverSession, approval_id: str, decision: ApprovalDecision
    ) -> None:
        return None

    async def close(self, handle: DriverSession) -> None:
        return None
