"""Sign in with a Grok plan through xAI's official Grok CLI."""

from __future__ import annotations

import asyncio

from fastapi import FastAPI
from pydantic import BaseModel

from agent import grok_subscription
from agent_server.app_deps import AppDeps


class GrokAccount(BaseModel):
    id: str
    connected: bool
    email: str | None = None
    plan: str | None = None


class GrokLoginProgress(BaseModel):
    phase: str = "idle"
    detail: str | None = None
    code: str | None = None
    url: str | None = None


class GrokAccountsResponse(BaseModel):
    installed: bool
    accounts: list[GrokAccount]
    login: GrokLoginProgress = GrokLoginProgress()


class GrokLoginStarted(BaseModel):
    accountId: str
    started: bool = True
    phase: str = "waiting"


def register_grok_subscription_routes(app: FastAPI, deps: AppDeps) -> None:
    _ = deps

    @app.get("/v1/auth/grok/accounts", response_model=GrokAccountsResponse)
    async def grok_accounts() -> GrokAccountsResponse:
        listed = await asyncio.to_thread(grok_subscription.list_accounts)
        return GrokAccountsResponse.model_validate(listed)

    @app.post("/v1/auth/grok/login", response_model=GrokLoginStarted)
    async def grok_login() -> GrokLoginStarted:
        return GrokLoginStarted.model_validate(grok_subscription.start_login())

    @app.post("/v1/auth/grok/cancel", response_model=GrokAccountsResponse)
    async def grok_cancel() -> GrokAccountsResponse:
        listed = await asyncio.to_thread(grok_subscription.cancel_login)
        return GrokAccountsResponse.model_validate(listed)

    @app.post("/v1/auth/grok/logout", response_model=GrokAccountsResponse)
    async def grok_logout() -> GrokAccountsResponse:
        listed = await asyncio.to_thread(grok_subscription.logout)
        return GrokAccountsResponse.model_validate(listed)
