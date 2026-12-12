"""Sign in with a Google plan through the official Antigravity CLI."""

from __future__ import annotations

import asyncio

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from agent import google_subscription
from agent_server.app_deps import AppDeps


class GoogleAccount(BaseModel):
    id: str
    connected: bool
    email: str | None = None
    plan: str | None = None


class GoogleLoginProgress(BaseModel):
    phase: str = "idle"
    detail: str | None = None
    code: str | None = None
    url: str | None = None


class GoogleAccountsResponse(BaseModel):
    installed: bool
    accounts: list[GoogleAccount]
    login: GoogleLoginProgress = GoogleLoginProgress()


class GoogleLoginStarted(BaseModel):
    accountId: str
    started: bool = True
    phase: str = "waiting"


class GoogleLoginRequest(BaseModel):
    mode: str = "personal"
    project: str | None = None
    location: str | None = None


def register_google_subscription_routes(app: FastAPI, deps: AppDeps) -> None:
    _ = deps

    @app.get("/v1/auth/google/accounts", response_model=GoogleAccountsResponse)
    async def google_accounts() -> GoogleAccountsResponse:
        listed = await asyncio.to_thread(google_subscription.list_accounts)
        return GoogleAccountsResponse.model_validate(listed)

    @app.post("/v1/auth/google/login", response_model=GoogleLoginStarted)
    async def google_login(body: GoogleLoginRequest | None = None) -> GoogleLoginStarted:
        mode = (body.mode if body else "personal").strip().lower()
        enterprise = mode == "enterprise"
        if mode not in {"personal", "enterprise"}:
            raise HTTPException(status_code=400, detail="Choose a personal account or Gemini Enterprise.")
        try:
            started = google_subscription.start_login(
                enterprise=enterprise,
                project=body.project if body else None,
                location=body.location if body else None,
            )
        except google_subscription.GoogleSubscriptionError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return GoogleLoginStarted.model_validate(started)

    @app.post("/v1/auth/google/cancel", response_model=GoogleAccountsResponse)
    async def google_cancel() -> GoogleAccountsResponse:
        listed = await asyncio.to_thread(google_subscription.cancel_login)
        return GoogleAccountsResponse.model_validate(listed)

    @app.post("/v1/auth/google/logout", response_model=GoogleAccountsResponse)
    async def google_logout() -> GoogleAccountsResponse:
        listed = await asyncio.to_thread(google_subscription.logout)
        return GoogleAccountsResponse.model_validate(listed)
