"""Normalized turn items shared by every coding-agent driver.

Drivers emit these; the runtime writes them into the existing session event
log as ``tool.started`` / ``tool.completed`` / ``assistant.*`` so the current
transcript keeps working, and also as ``coding.item`` for the richer cards.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

ItemKind = Literal[
    "message",
    "reasoning",
    "command",
    "file_change",
    "tool",
    "approval",
]

ItemStatus = Literal["pending", "running", "completed", "error", "declined"]

ApprovalDecision = Literal["accept", "acceptForSession", "decline", "cancel"]

RuntimeMode = Literal[
    "approval-required",
    "auto-accept-edits",
    "auto",
    "full-access",
]

WorkspaceMode = Literal["local", "worktree"]

DriverId = Literal["codex", "claude", "acp", "builtin", "fake"]


@dataclass
class TurnItem:
    id: str
    kind: ItemKind
    status: ItemStatus = "pending"
    title: str = ""
    text: str = ""
    command: str | None = None
    cwd: str | None = None
    output: str = ""
    path: str | None = None
    diff: str | None = None
    tool_name: str | None = None
    arguments: Any = None
    error: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)

    def to_payload(self) -> dict[str, Any]:
        return {
            "itemId": self.id,
            "kind": self.kind,
            "status": self.status,
            "title": self.title,
            "text": self.text,
            "command": self.command,
            "cwd": self.cwd,
            "output": self.output,
            "path": self.path,
            "diff": self.diff,
            "toolName": self.tool_name,
            "arguments": self.arguments,
            "error": self.error,
            **self.extra,
        }


@dataclass
class ApprovalRequest:
    id: str
    item_id: str
    kind: str
    command: str | None = None
    reason: str | None = None
    cwd: str | None = None

    def to_payload(self) -> dict[str, Any]:
        return {
            "approvalId": self.id,
            "itemId": self.item_id,
            "kind": self.kind,
            "command": self.command,
            "reason": self.reason,
            "cwd": self.cwd,
        }


@dataclass
class ModelOption:
    id: str
    label: str
    description: str = ""
    options: list[dict[str, Any]] = field(default_factory=list)

    def to_payload(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "label": self.label,
            "description": self.description,
            "options": self.options,
        }


@dataclass
class AccountStatus:
    driver: str
    installed: bool
    signed_in: bool
    plan_label: str | None = None
    email: str | None = None
    detail: str | None = None

    def to_payload(self) -> dict[str, Any]:
        return {
            "driver": self.driver,
            "installed": self.installed,
            "signedIn": self.signed_in,
            "planLabel": self.plan_label,
            "email": self.email,
            "detail": self.detail,
        }


@dataclass
class UsageWindow:
    label: str
    used_percent: float | None = None
    resets_at: str | None = None

    def to_payload(self) -> dict[str, Any]:
        return {
            "label": self.label,
            "usedPercent": self.used_percent,
            "resetsAt": self.resets_at,
        }
