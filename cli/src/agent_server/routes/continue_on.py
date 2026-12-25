"""Continue a chat on another machine: send it, and receive one."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from fastapi import FastAPI, HTTPException

from agent.coding_agents.flag import coding_features_enabled
from agent_server import continue_on
from agent_server.app_deps import AppDeps
from agent_server.models.base import ApiModel
from agent_server.models.sessions import AgentSession
from agent_server.routes.repositories import _clone, _clone_name

# Cloning a large repository on the other machine can take minutes.
_SEND_TIMEOUT_SECONDS = 900
_LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}


class ContinueOnRemoteRequest(ApiModel):
    # Address of the SSH tunnel to the other machine's Sandwalk server.
    base_url: str
    api_key: str | None = None


class ContinueOnResult(ApiModel):
    session: AgentSession
    repository_path: str | None = None
    notes: list[str] = []


class ImportSessionRequest(ApiModel):
    bundle: dict[str, Any]


def _tunnel_url(raw: str) -> str:
    """Accept only an SSH tunnel on this machine.

    The request carries a whole conversation and source changes. Sending it
    to an address the caller names freely would let a page post a chat to
    any host, so the target must be the local end of a tunnel.
    """
    parsed = urlparse((raw or "").strip())
    if parsed.scheme not in {"http", "https"} or parsed.hostname not in _LOOPBACK_HOSTS:
        raise HTTPException(
            status_code=400,
            detail="Connect to the machine over SSH first, then continue the chat there.",
        )
    return f"{parsed.scheme}://{parsed.netloc}"


def register_continue_on_routes(app: FastAPI, deps: AppDeps) -> None:
    store = deps.store
    service = deps.service

    def _guard() -> None:
        if not coding_features_enabled():
            raise HTTPException(status_code=404, detail="Coding features are disabled.")

    @app.post("/v1/sessions/import", response_model=ContinueOnResult, status_code=201)
    async def import_session(payload: ImportSessionRequest) -> ContinueOnResult:
        """Receive a chat sent from another machine."""
        _guard()

        def _run() -> ContinueOnResult:
            bundle = payload.bundle
            repository = bundle.get("repository") or None
            root: Path | None = None
            fresh = False
            notes = [str(note) for note in bundle.get("notes") or []]
            if repository:
                url = str(repository.get("originUrl") or "")
                fresh = not (Path.home() / "Projects" / _clone_name(url)).exists()
                try:
                    root = _clone(url, None)
                except HTTPException as exc:
                    notes.append(f"The repository could not be cloned here: {exc.detail}")
                else:
                    store.upsert_repository(str(root.resolve()))
            try:
                session, placed = continue_on.import_bundle(
                    service, store, bundle, repository_root=root, fresh_clone=fresh
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            return ContinueOnResult(
                session=session,
                repository_path=str(root) if root else None,
                notes=[*notes, *placed],
            )

        return await asyncio.to_thread(_run)

    @app.post("/v1/sessions/{session_id}/continue/remote", response_model=ContinueOnResult)
    async def continue_on_remote(
        session_id: str, payload: ContinueOnRemoteRequest
    ) -> ContinueOnResult:
        """Send this chat to the machine at the other end of an SSH tunnel."""
        _guard()
        target = _tunnel_url(payload.base_url)
        try:
            bundle = await asyncio.to_thread(continue_on.build_bundle, store, session_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Session not found.") from exc
        headers = {"Authorization": f"Bearer {payload.api_key}"} if payload.api_key else {}
        try:
            async with httpx.AsyncClient(timeout=_SEND_TIMEOUT_SECONDS) as http:
                response = await http.post(
                    f"{target}/v1/sessions/import", json={"bundle": bundle}, headers=headers
                )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=502, detail=f"Could not reach the other machine: {exc}"
            ) from exc
        if response.status_code in {404, 405}:
            raise HTTPException(
                status_code=502,
                detail=(
                    "Sandwalk on that machine cannot receive chats. Update it, "
                    "turn on coding features there, then try again."
                ),
            )
        if response.status_code >= 400:
            try:
                detail = response.json().get("detail")
            except ValueError:
                detail = None
            raise HTTPException(
                status_code=502,
                detail=str(detail or f"The other machine answered {response.status_code}."),
            )
        return ContinueOnResult.model_validate(response.json())
