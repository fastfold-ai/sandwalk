"""Sign in with a Cursor plan through the official Cursor CLI."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from agent import cursor_subscription
from agent_server.app_deps import AppDeps


class CursorAccount(BaseModel):
    id: str
    connected: bool
    email: str | None = None
    plan: str | None = None


class CursorLoginProgress(BaseModel):
    phase: str = "idle"
    detail: str | None = None


class CursorAccountsResponse(BaseModel):
    installed: bool
    accounts: list[CursorAccount]
    login: CursorLoginProgress = CursorLoginProgress()


class CursorLoginStarted(BaseModel):
    accountId: str
    started: bool = True
    phase: str = "waiting"


def register_cursor_subscription_routes(app: FastAPI, deps: AppDeps) -> None:
    _ = deps

    @app.get("/v1/auth/cursor/accounts", response_model=CursorAccountsResponse)
    async def cursor_accounts() -> CursorAccountsResponse:
        return CursorAccountsResponse.model_validate(cursor_subscription.list_accounts())

    @app.post("/v1/auth/cursor/login", response_model=CursorLoginStarted)
    async def cursor_login() -> CursorLoginStarted:
        try:
            started = cursor_subscription.start_login()
        except cursor_subscription.CursorSubscriptionError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return CursorLoginStarted.model_validate(started)

    @app.post("/v1/auth/cursor/cancel", response_model=CursorAccountsResponse)
    async def cursor_cancel() -> CursorAccountsResponse:
        return CursorAccountsResponse.model_validate(cursor_subscription.cancel_login())

    @app.post("/v1/auth/cursor/logout", response_model=CursorAccountsResponse)
    async def cursor_logout() -> CursorAccountsResponse:
        return CursorAccountsResponse.model_validate(cursor_subscription.logout())
