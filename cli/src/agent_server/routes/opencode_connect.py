"""Connect the OpenCode key already saved by the OpenCode CLI."""

from __future__ import annotations

from fastapi import FastAPI
from pydantic import BaseModel

from agent import opencode_connect
from agent_server.app_deps import AppDeps


class OpenCodeStatus(BaseModel):
    connected: bool
    imported: bool = False
    available: bool = False


def register_opencode_connect_routes(app: FastAPI, deps: AppDeps) -> None:
    _ = deps

    @app.get("/v1/auth/opencode/status", response_model=OpenCodeStatus)
    async def opencode_status() -> OpenCodeStatus:
        return OpenCodeStatus.model_validate(opencode_connect.status())

    @app.post("/v1/auth/opencode/connect", response_model=OpenCodeStatus)
    async def opencode_connect_key() -> OpenCodeStatus:
        return OpenCodeStatus.model_validate(opencode_connect.import_cli_key())
