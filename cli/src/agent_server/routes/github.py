"""GitHub clone, repo create, publish, pull requests."""

from __future__ import annotations

import asyncio
import subprocess
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query

from agent.coding_agents.flag import coding_features_enabled
from agent_server.app_deps import AppDeps
from agent_server.git_service.repo import GitError, GitRepo
from agent_server.github_service.client import GitHubClient, GitHubError, save_github_token
from agent_server.models.base import ApiModel


class TokenRequest(ApiModel):
    token: str


class CloneRequest(ApiModel):
    url: str
    dest: str


class CreateRepoRequest(ApiModel):
    name: str
    private: bool = True
    path: str


class PullRequestBody(ApiModel):
    owner: str
    repo: str
    title: str
    head: str
    base: str = "main"
    body: str = ""


def register_github_routes(app: FastAPI, deps: AppDeps) -> None:
    def _guard() -> None:
        if not coding_features_enabled():
            raise HTTPException(status_code=404, detail="Coding features are disabled.")

    @app.post("/v1/github/token")
    async def set_token(payload: TokenRequest) -> dict[str, bool]:
        _guard()
        save_github_token(payload.token)
        return {"saved": True}

    @app.get("/v1/github/status")
    async def github_status() -> dict[str, Any]:
        _guard()
        client = GitHubClient()
        if not client.token:
            return {"signedIn": False}
        try:
            user = await asyncio.to_thread(client.viewer)
        except GitHubError as exc:
            return {"signedIn": False, "detail": str(exc)}
        return {"signedIn": True, "login": user.get("login")}

    @app.get("/v1/github/repos")
    async def github_repos(q: str = Query(default="")) -> dict[str, Any]:
        _guard()
        try:
            repos = await asyncio.to_thread(GitHubClient().list_repos, q)
        except GitHubError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"repos": repos}

    @app.post("/v1/github/clone")
    async def github_clone(payload: CloneRequest) -> dict[str, str]:
        _guard()
        dest = Path(payload.dest).expanduser()
        dest.parent.mkdir(parents=True, exist_ok=True)

        def _clone() -> None:
            proc = subprocess.run(
                ["git", "clone", payload.url, str(dest)],
                capture_output=True,
                text=True,
                check=False,
            )
            if proc.returncode != 0:
                raise GitError((proc.stderr or proc.stdout).strip())

        try:
            await asyncio.to_thread(_clone)
        except GitError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"path": str(dest)}

    @app.post("/v1/github/repos")
    async def github_create_repo(payload: CreateRepoRequest) -> dict[str, Any]:
        _guard()
        path = Path(payload.path).expanduser()
        path.mkdir(parents=True, exist_ok=True)
        repo = GitRepo(path)
        if not repo.is_repo():
            await asyncio.to_thread(repo.init)
        try:
            created = await asyncio.to_thread(
                GitHubClient().create_repo, payload.name, private=payload.private
            )
        except GitHubError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        clone_url = created.get("clone_url")
        if clone_url:
            await asyncio.to_thread(
                subprocess.run,
                ["git", "remote", "add", "origin", clone_url],
                cwd=str(path),
                check=False,
            )
        return {"repo": created, "path": str(path)}

    @app.post("/v1/github/pulls")
    async def github_pull(payload: PullRequestBody) -> dict[str, Any]:
        _guard()
        try:
            pr = await asyncio.to_thread(
                GitHubClient().create_pull,
                payload.owner,
                payload.repo,
                title=payload.title,
                head=payload.head,
                base=payload.base,
                body=payload.body,
            )
        except GitHubError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return pr
