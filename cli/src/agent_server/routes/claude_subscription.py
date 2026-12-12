"""Sign in with a Claude plan through the official Claude Code binary."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from agent import claude_subscription
from agent_server.app_deps import AppDeps


class ClaudeAccount(BaseModel):
    id: str
    connected: bool
    email: str | None = None
    plan: str | None = None
    authMethod: str | None = None


class ClaudeLoginProgress(BaseModel):
    phase: str = "idle"
    detail: str | None = None


class ClaudeAccountsResponse(BaseModel):
    installed: bool
    accounts: list[ClaudeAccount]
    login: ClaudeLoginProgress = ClaudeLoginProgress()


class ClaudeLoginStart(BaseModel):
    accountId: str | None = None


class ClaudeLoginStarted(BaseModel):
    accountId: str
    started: bool = True
    phase: str = "waiting"


class ClaudeLogout(BaseModel):
    accountId: str = Field(min_length=1)


def register_claude_subscription_routes(app: FastAPI, deps: AppDeps) -> None:
    _ = deps

    @app.get("/v1/auth/claude/accounts", response_model=ClaudeAccountsResponse)
    async def claude_accounts() -> ClaudeAccountsResponse:
        return ClaudeAccountsResponse.model_validate(claude_subscription.list_accounts())

    @app.post("/v1/auth/claude/login", response_model=ClaudeLoginStarted)
    async def claude_login(body: ClaudeLoginStart | None = None) -> ClaudeLoginStarted:
        account_id = body.accountId if body else None
        try:
            started = claude_subscription.start_login(account_id)
        except claude_subscription.ClaudeSubscriptionError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return ClaudeLoginStarted.model_validate(started)

    @app.post("/v1/auth/claude/cancel", response_model=ClaudeAccountsResponse)
    async def claude_cancel() -> ClaudeAccountsResponse:
        return ClaudeAccountsResponse.model_validate(claude_subscription.cancel_login())

    @app.post("/v1/auth/claude/logout", response_model=ClaudeAccountsResponse)
    async def claude_logout(body: ClaudeLogout) -> ClaudeAccountsResponse:
        try:
            listed = claude_subscription.logout(body.accountId)
        except claude_subscription.ClaudeSubscriptionError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return ClaudeAccountsResponse.model_validate(listed)
