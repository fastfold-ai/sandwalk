"""Coding-agent catalog, session binding, and approvals."""

from __future__ import annotations

import asyncio
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from pydantic import Field

from agent.coding_agents.flag import coding_features_enabled
from agent.coding_agents.registry import get_driver
from agent.coding_agents.runtime import resolve_coding_approval
from agent_server.app_deps import AppDeps
from agent_server.models.base import ApiModel


class BindDriverRequest(ApiModel):
    driver: Literal["codex", "claude", "acp", "builtin", "fake"]
    runtime_mode: Literal[
        "approval-required", "auto-accept-edits", "auto", "full-access"
    ] = "auto-accept-edits"
    workspace_mode: Literal["local", "worktree"] = "local"
    base_branch: str | None = None
    model: str | None = None


class ApprovalDecisionRequest(ApiModel):
    approval_id: str
    decision: Literal["accept", "acceptForSession", "decline", "cancel"]


class CodingFeaturesResponse(ApiModel):
    enabled: bool
    drivers: list[str] = Field(default_factory=lambda: ["codex", "claude", "acp", "builtin", "fake"])


def _require_flag() -> None:
    if not coding_features_enabled():
        raise HTTPException(status_code=404, detail="Coding features are disabled.")


def register_coding_agent_routes(app: FastAPI, deps: AppDeps) -> None:
    store = deps.store

    @app.get("/v1/coding-agents", response_model=CodingFeaturesResponse)
    async def coding_features() -> CodingFeaturesResponse:
        return CodingFeaturesResponse(enabled=coding_features_enabled())

    @app.get("/v1/coding-agents/{driver_id}/status")
    async def driver_status(driver_id: str) -> dict[str, Any]:
        _require_flag()
        try:
            driver = get_driver(driver_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        status = await driver.account_status()
        limits = await driver.usage_limits()
        models = await driver.list_models()
        return {
            "status": status.to_payload(),
            "limits": [row.to_payload() for row in limits],
            "models": [row.to_payload() for row in models],
        }

    @app.post("/v1/sessions/{session_id}/coding")
    async def bind_driver(session_id: str, payload: BindDriverRequest) -> dict[str, Any]:
        _require_flag()
        session = await asyncio.to_thread(store.get_session, session_id)
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found.")
        worktree_path = None
        branch = None
        cwd = session.workspace_path
        if payload.workspace_mode == "worktree":
            if not cwd:
                raise HTTPException(status_code=400, detail="Session has no workspace folder.")
            from agent_server.git_service.worktrees import create_worktree

            dest, branch = await asyncio.to_thread(
                create_worktree,
                cwd,
                session_id=session_id,
                base_branch=payload.base_branch,
            )
            worktree_path = str(dest)
        await asyncio.to_thread(
            store.update_session_coding,
            session_id,
            driver=payload.driver,
            runtime_mode=payload.runtime_mode,
            workspace_mode=payload.workspace_mode,
            worktree_path=worktree_path,
            branch=branch,
            base_branch=payload.base_branch,
            model=payload.model,
        )
        updated = await asyncio.to_thread(store.get_session, session_id)
        return updated.model_dump(by_alias=True) if updated else {}

    @app.post("/v1/sessions/{session_id}/coding/approvals")
    async def coding_approval(session_id: str, payload: ApprovalDecisionRequest) -> dict[str, bool]:
        _require_flag()
        ok = resolve_coding_approval(session_id, payload.approval_id, payload.decision)
        if not ok:
            raise HTTPException(status_code=409, detail="No pending approval.")
        return {"accepted": True}
