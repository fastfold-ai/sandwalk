from __future__ import annotations

from datetime import datetime
from typing import Literal

from agent_server.models.base import ApiModel

SessionStatus = Literal[
    "idle", "running", "awaiting_approval", "interrupted", "error"
]


OrganizeLabel = Literal["pinned", "archive"]


SandboxBackendChoice = Literal["builtin", "modal"]

# pending = still eligible for auto-title; auto = model-generated; user = manual rename
TitleSource = Literal["pending", "auto", "user"]

# Connector/origin that spawned the session; None means it started locally.
# claude / codex / opencode / fx / hermes mark a chat imported from that CLI's history.
SessionSource = Literal[
    "slack",
    "bench",
    "capy",
    "automation",
    "claude",
    "codex",
    "opencode",
    "fx",
    "hermes",
]

# Product surface for usage attribution (independent of Slack `source`).
ClientSurface = Literal["cli", "ui", "slack", "unknown"]


class AgentSession(ApiModel):
    id: str
    title: str
    title_source: TitleSource = "pending"
    status: SessionStatus = "idle"
    organize_label: OrganizeLabel | None = None
    project_id: str | None = None
    specialist_id: str | None = None
    sandbox_backend: SandboxBackendChoice | None = None
    # Per-chat model; null means fall back to global runtime settings.
    provider: str | None = None
    model: str | None = None
    openai_profile_id: str | None = None
    workspace_path: str | None = None
    source: SessionSource | None = None
    # Human-readable origin, e.g. "#dev-ops · Acme" — shown next to the source icon.
    source_label: str | None = None
    client_surface: ClientSurface = "unknown"
    snoozed: bool = False
    automation_id: str | None = None
    # Coding-agent binding. Null driver means the built-in chat runtime.
    driver: str | None = None
    runtime_mode: str | None = None
    workspace_mode: str | None = None
    worktree_path: str | None = None
    branch: str | None = None
    base_branch: str | None = None
    last_message_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class CreateSessionRequest(ApiModel):
    title: str | None = None
    workspace_path: str | None = None
    project_id: str | None = None
    specialist_id: str | None = None
    sandbox_backend: SandboxBackendChoice | None = None
    client_surface: ClientSurface | None = None
    # Optional override; otherwise create snapshots global llm.* defaults.
    provider: str | None = None
    model: str | None = None
    openai_profile_id: str | None = None


class DuplicateSessionRequest(ApiModel):
    """Optional title for the copy; defaults to "<source title> (copy)"."""

    title: str | None = None


class UpdateSessionRequest(ApiModel):
    title: str | None = None
    organize_label: OrganizeLabel | None = None
    clear_organize_label: bool = False
    project_id: str | None = None
    clear_project_id: bool = False
    specialist_id: str | None = None
    clear_specialist_id: bool = False
    sandbox_backend: SandboxBackendChoice | None = None
    clear_sandbox_backend: bool = False
    provider: str | None = None
    model: str | None = None
    openai_profile_id: str | None = None
    clear_llm: bool = False
    snoozed: bool | None = None


class AutoTitleSessionRequest(ApiModel):
    force: bool = False


class SessionSandboxStatus(ApiModel):
    session_id: str
    backend: SandboxBackendChoice
    session_backend: SandboxBackendChoice | None = None
    global_backend: SandboxBackendChoice = "builtin"
    status: Literal[
        "ready", "running", "stopped", "unavailable", "starting", "stopping"
    ] = "ready"
    provider_sandbox_name: str | None = None
    modal_configured: bool = False
    compute_type: str = "cpu"
    gpu_class: str = "T4"
    cpu_cores: float = 2.0
    ram_gb: float = 8.0
    cpu_image: str = "python:3.12-slim"
    gpu_image: str = "pytorch/pytorch:2.4.0-cuda12.4-cudnn9-runtime"
    # Active base image for the current compute mode (CPU or GPU).
    base_image: str = "python:3.12-slim"
    detail: str | None = None
    # When this server attached to the running sandbox. None unless running.
    started_at: datetime | None = None
    # What the next Modal sandbox will be created with. A running sandbox
    # keeps the limits it started with; Modal cannot change them afterwards.
    configured_idle_timeout_seconds: int | None = None
    configured_max_lifetime_seconds: int | None = None
    # Lifetime rules of the running (or just-ended) Modal sandbox.
    idle_timeout_seconds: int | None = None
    max_lifetime_seconds: int | None = None
    # Hard stop time. Only known for a sandbox this server created.
    expires_at: datetime | None = None
    # Last command this server sent, and whether one is running now. Modal
    # does not report idle time; the idle countdown is built from these.
    last_active_at: datetime | None = None
    busy: bool = False
    # Set when Modal ended the sandbox on its own (not a user Stop).
    stopped_at: datetime | None = None
    stop_reason: Literal["idle", "time_limit", "timeout", "ended"] | None = None


class SessionList(ApiModel):
    data: list[AgentSession]


class SessionRevision(ApiModel):
    """Cheap watermark for session-list polling (count + newest update + running)."""

    revision: str


class DeleteSessionResponse(ApiModel):
    deleted: bool = True


class InterruptRunResponse(ApiModel):
    interrupted: bool


class CompactSessionRequest(ApiModel):
    instructions: str | None = None


class CompactSessionResponse(ApiModel):
    turns_before: int
    turns_after: int = 2
    summary: str


class HitlDecision(ApiModel):
    type: Literal["approve", "edit", "reject", "respond"]
    message: str | None = None
    edited_action: dict | None = None
    # "remaining" auto-approves matching skill install/remove calls for this run
    scope: Literal["remaining", "once"] | None = None


class SubmitApprovalsRequest(ApiModel):
    decisions: list[HitlDecision]
    interrupt_id: str | None = None


class SubmitApprovalsResponse(ApiModel):
    accepted: bool = True
    interrupt_id: str | None = None
