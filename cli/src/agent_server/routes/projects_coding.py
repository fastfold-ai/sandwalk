"""Project flows that need git: new project folder, import CLI history."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException

from agent.coding_agents.flag import coding_features_enabled
from agent_server.app_deps import AppDeps
from agent_server.git_service.repo import GitRepo
from agent_server.models.base import ApiModel


class NewProjectRequest(ApiModel):
    name: str
    parent: str | None = None
    init_git: bool = True


def register_project_coding_routes(app: FastAPI, deps: AppDeps) -> None:
    store = deps.store

    def _guard() -> None:
        if not coding_features_enabled():
            raise HTTPException(status_code=404, detail="Coding features are disabled.")

    @app.post("/v1/projects/new-folder")
    async def new_project_folder(payload: NewProjectRequest) -> dict[str, Any]:
        _guard()
        parent = Path(payload.parent or (Path.home() / "Projects")).expanduser()
        slug = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in payload.name).strip("-")
        dest = parent / (slug or "project")
        dest.mkdir(parents=True, exist_ok=False)
        readme = dest / "README.md"
        readme.write_text(f"# {payload.name}\n", encoding="utf-8")
        if payload.init_git:
            repo = GitRepo(dest)
            await asyncio.to_thread(repo.init)
            await asyncio.to_thread(repo.commit, "Initial commit")
        project = await asyncio.to_thread(
            store.create_project, name=payload.name, folder_path=str(dest)
        )
        return project.model_dump(by_alias=True)
