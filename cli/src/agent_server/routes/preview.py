"""Running local servers and browser preview helpers."""

from __future__ import annotations

import asyncio
from typing import Any

from fastapi import FastAPI, HTTPException

from agent.coding_agents.flag import coding_features_enabled
from agent_server.app_deps import AppDeps
from agent_server.models.base import ApiModel
from agent_server.preview_service.ports import list_listening_servers, stop_server


class StopServerRequest(ApiModel):
    pid: int


def register_preview_routes(app: FastAPI, deps: AppDeps) -> None:
    def _guard() -> None:
        if not coding_features_enabled():
            raise HTTPException(status_code=404, detail="Coding features are disabled.")

    @app.get("/v1/preview/servers")
    async def preview_servers() -> dict[str, Any]:
        _guard()
        servers = await asyncio.to_thread(list_listening_servers)
        return {"servers": servers}

    @app.post("/v1/preview/servers/stop")
    async def preview_stop(payload: StopServerRequest) -> dict[str, bool]:
        _guard()
        try:
            await asyncio.to_thread(stop_server, payload.pid)
        except OSError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"stopped": True}
