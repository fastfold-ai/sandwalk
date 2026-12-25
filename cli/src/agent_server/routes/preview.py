"""Dev servers a chat started, for its browser panel."""

from __future__ import annotations

import asyncio
import re
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException

from agent.coding_agents.flag import coding_features_enabled
from agent_server.app_deps import AppDeps
from agent_server.models.base import ApiModel
from agent_server.preview_service.ports import list_session_servers, stop_session_server
from agent_server.service import default_workspace_path


class StopServerRequest(ApiModel):
    pid: int


class SnapshotRequest(ApiModel):
    url: str


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.title = ""
        self._in_title = False
        self._chunks: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "title":
            self._in_title = True

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False

    def handle_data(self, data: str) -> None:
        text = data.strip()
        if not text:
            return
        if self._in_title and not self.title:
            self.title = text
        elif not self._in_title:
            self._chunks.append(text)

    def text(self) -> str:
        return re.sub(r"\s+", " ", " ".join(self._chunks)).strip()[:4000]


def _snapshot_url(url: str) -> dict[str, str]:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("Only http and https pages can be snapshotted.")
    req = urllib.request.Request(url, headers={"User-Agent": "sandwalk"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            raw = resp.read(200_000).decode("utf-8", "replace")
    except urllib.error.URLError as exc:
        raise ValueError(str(exc.reason) if getattr(exc, "reason", None) else str(exc)) from exc
    parser = _TextExtractor()
    parser.feed(raw)
    return {"url": url, "title": parser.title or parsed.netloc, "text": parser.text()}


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

    @app.post("/v1/sessions/{session_id}/preview/snapshot")
    async def preview_snapshot(session_id: str, payload: SnapshotRequest) -> dict[str, str]:
        _guard()
        _root(session_id)
        try:
            return await asyncio.to_thread(_snapshot_url, payload.url)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
