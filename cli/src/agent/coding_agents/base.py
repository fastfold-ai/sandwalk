"""Driver interface every coding agent implements."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass, field
from typing import Any, Protocol

from agent.coding_agents.events import (
    AccountStatus,
    ApprovalDecision,
    ApprovalRequest,
    ModelOption,
    RuntimeMode,
    TurnItem,
    UsageWindow,
)

EventSink = Callable[[str, dict[str, Any]], None]


@dataclass
class DriverSession:
    """Live handle for one Sandwalk session bound to a driver."""

    session_id: str
    driver: str
    cwd: str
    native_thread_id: str | None = None
    native_turn_id: str | None = None
    model: str | None = None
    runtime_mode: RuntimeMode = "auto-accept-edits"
    extra: dict[str, Any] = field(default_factory=dict)


class CodingAgentDriver(Protocol):
    id: str

    async def account_status(self) -> AccountStatus: ...

    async def usage_limits(self) -> list[UsageWindow]: ...

    async def list_models(self) -> list[ModelOption]: ...

    async def start(self, handle: DriverSession) -> DriverSession: ...

    async def resume(self, handle: DriverSession) -> DriverSession: ...

    def send_turn(
        self, handle: DriverSession, text: str
    ) -> AsyncIterator[TurnItem | ApprovalRequest]: ...

    async def steer(self, handle: DriverSession, text: str) -> None: ...

    async def interrupt(self, handle: DriverSession) -> None: ...

    async def resolve_approval(
        self, handle: DriverSession, approval_id: str, decision: ApprovalDecision
    ) -> None: ...

    async def close(self, handle: DriverSession) -> None: ...
