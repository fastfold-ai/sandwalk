"""Dev servers a chat started, for its browser panel."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException

from agent.coding_agents.flag import coding_features_enabled
from agent_server.app_deps import AppDeps
from agent_server.models.base import ApiModel
from agent_server.preview_service.ports import list_session_servers, stop_session_server
from agent_server.service import default_workspace_path


class StopServerRequest(ApiModel):
    pid: int


def register_preview_routes(app: FastAPI, deps: AppDeps) -> None:
    store = deps.store

    def _guard() -> None:
        if not coding_features_enabled():
            raise HTTPException(status_code=404, detail="Coding features are disabled.")

    def _root(session_id: str) -> Path:
        session = store.get_session(session_id)
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found.")
        folder = session.worktree_path or session.workspace_path
        return Path(folder) if folder else default_workspace_path(session_id)

    @app.get("/v1/sessions/{session_id}/preview/servers")
    async def preview_servers(session_id: str) -> dict[str, Any]:
        _guard()
        root = _root(session_id)
        servers = await asyncio.to_thread(list_session_servers, root)
        return {"servers": servers}

    @app.post("/v1/sessions/{session_id}/preview/servers/stop")
    async def preview_stop(session_id: str, payload: StopServerRequest) -> dict[str, bool]:
        _guard()
        root = _root(session_id)
        try:
            stopped = await asyncio.to_thread(stop_session_server, root, payload.pid)
        except OSError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not stopped:
            raise HTTPException(
                status_code=404, detail="That process is not a server of this chat."
            )
        return {"stopped": True}
