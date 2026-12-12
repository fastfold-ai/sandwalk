"""Free OpenCode models through the official OpenCode CLI."""

from __future__ import annotations

import asyncio

from fastapi import FastAPI
from pydantic import BaseModel

from agent import opencode_plan
from agent_server.app_deps import AppDeps


class OpenCodePlanAccount(BaseModel):
    id: str
    connected: bool
    email: str | None = None
    plan: str | None = None


class OpenCodePlanLogin(BaseModel):
    phase: str = "idle"
    detail: str | None = None
    code: str | None = None
    url: str | None = None


class OpenCodePlanAccounts(BaseModel):
    installed: bool
    accounts: list[OpenCodePlanAccount]
    login: OpenCodePlanLogin = OpenCodePlanLogin()


class OpenCodePlanStarted(BaseModel):
    accountId: str
    started: bool = True
    phase: str = "waiting"
    url: str | None = None


class OpenCodePlanLoginRequest(BaseModel):
    force: bool = False


def register_opencode_plan_routes(app: FastAPI, deps: AppDeps) -> None:
    _ = deps

    @app.get("/v1/auth/opencode/plan", response_model=OpenCodePlanAccounts)
    async def opencode_plan_accounts() -> OpenCodePlanAccounts:
        listed = await asyncio.to_thread(opencode_plan.list_accounts)
        return OpenCodePlanAccounts.model_validate(listed)

    @app.post("/v1/auth/opencode/plan/login", response_model=OpenCodePlanStarted)
    async def opencode_plan_login(
        body: OpenCodePlanLoginRequest | None = None,
    ) -> OpenCodePlanStarted:
        started = await asyncio.to_thread(
            opencode_plan.start_login, force=bool(body and body.force)
        )
        return OpenCodePlanStarted.model_validate(started)

    @app.post("/v1/auth/opencode/plan/cancel", response_model=OpenCodePlanAccounts)
    async def opencode_plan_cancel() -> OpenCodePlanAccounts:
        listed = await asyncio.to_thread(opencode_plan.cancel_login)
        return OpenCodePlanAccounts.model_validate(listed)

    @app.post("/v1/auth/opencode/plan/logout", response_model=OpenCodePlanAccounts)
    async def opencode_plan_logout() -> OpenCodePlanAccounts:
        listed = await asyncio.to_thread(opencode_plan.logout)
        return OpenCodePlanAccounts.model_validate(listed)
