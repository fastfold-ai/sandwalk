"""Repositories: the local folders coding chats run in.

A repository is a folder on this machine, usually a git checkout. It is a
separate thing from a project: a project groups chats, a repository is where
the agent reads and writes code. A new chat picks a repository and a branch.
"""

from __future__ import annotations

import asyncio
import os
import re
import subprocess
from pathlib import Path

from fastapi import FastAPI, HTTPException

from agent.coding_agents.flag import coding_features_enabled
from agent_server.app_deps import AppDeps
from agent_server.git_service.repo import GitError, GitRepo, run_git
from agent_server.models.repositories import (
    AddRepositoryRequest,
    CloneRepositoryRequest,
    Repository,
    RepositoryBranches,
    RepositoryList,
    SwitchRepositoryBranchRequest,
)


def _current_branch(path: Path) -> tuple[bool, str | None]:
    """Return (is_git, branch). A detached HEAD reports its short sha."""
    repo = GitRepo(path)
    if not repo.is_repo():
        return False, None
    try:
        return True, run_git(path, "symbolic-ref", "--short", "HEAD").strip() or None
    except GitError:
        try:
            return True, run_git(path, "rev-parse", "--short", "HEAD").strip() or None
        except GitError:
            # A fresh `git init` has no commits yet.
            return True, None


def _with_disk_state(repository: Repository) -> Repository:
    path = Path(repository.path)
    if not path.is_dir():
        return repository.model_copy(update={"exists": False})
    is_git, branch = _current_branch(path)
    return repository.model_copy(update={"exists": True, "is_git": is_git, "branch": branch})


def _resolve_folder(raw: str) -> Path:
    text = (raw or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Choose a folder.")
    folder = Path(text).expanduser().resolve()
    if not folder.is_dir():
        raise HTTPException(status_code=400, detail=f"Folder does not exist: {folder}")
    # A folder inside a checkout registers the checkout, so one repository
    # never shows up twice under different subfolders.
    repo = GitRepo(folder)
    if repo.is_repo():
        try:
            return repo.root().resolve()
        except GitError:
            return folder
    return folder


# https://host/org/repo(.git), ssh://..., or the scp form git@host:org/repo.
_GIT_URL = re.compile(r"^(https?://|ssh://|git://|[\w.-]+@[\w.-]+:)\S+$")
_CLONE_TIMEOUT_SECONDS = 600


def _clone_name(url: str) -> str:
    tail = url.rstrip("/").rsplit("/", 1)[-1].rsplit(":", 1)[-1]
    name = tail[:-4] if tail.endswith(".git") else tail
    cleaned = "".join(ch if ch.isalnum() or ch in "-_." else "-" for ch in name).strip("-.")
    return cleaned or "repository"


def _clone(url: str, parent: str | None) -> Path:
    """Clone ``url`` on this machine and return the checkout folder."""
    target = (url or "").strip()
    if not _GIT_URL.match(target):
        raise HTTPException(
            status_code=400,
            detail="Enter a git URL, such as https://github.com/org/repo.git.",
        )
    base = Path(parent or (Path.home() / "Projects")).expanduser().resolve()
    dest = base / _clone_name(target)
    if dest.exists():
        # Cloning twice is common (the picker is the only way in on a remote
        # machine). Reuse the folder when it is already that repository.
        if GitRepo(dest).is_repo():
            origin = run_git(dest, "remote", "get-url", "origin", check=False).strip()
            if origin == target:
                return dest
        raise HTTPException(
            status_code=409,
            detail=f"{dest} already exists. Add that folder instead, or move it.",
        )
    try:
        base.mkdir(parents=True, exist_ok=True)
        proc = subprocess.run(
            # `--` keeps a crafted URL from being read as a git option.
            ["git", "clone", "--", target, str(dest)],
            capture_output=True,
            text=True,
            timeout=_CLONE_TIMEOUT_SECONDS,
            check=False,
            # Never stop to ask for a password: there is no terminal to answer.
            env={**os.environ, "GIT_TERMINAL_PROMPT": "0"},
        )
    except subprocess.TimeoutExpired as exc:
        raise HTTPException(status_code=504, detail="Clone timed out.") from exc
    except OSError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "git clone failed").strip()
        raise HTTPException(status_code=400, detail=detail)
    return dest


def _branches(path: Path) -> RepositoryBranches:
    is_git, current = _current_branch(path)
    if not is_git:
        return RepositoryBranches(is_git=False)
    names = [
        line.strip()
        for line in run_git(
            path,
            "branch",
            "--sort=-committerdate",
            "--format=%(refname:short)",
            check=False,
        ).splitlines()
        if line.strip() and not line.strip().startswith("(")
    ]
    if current and current in names:
        names.remove(current)
        names.insert(0, current)
    dirty = bool(run_git(path, "status", "--porcelain=v1", check=False).strip())
    return RepositoryBranches(is_git=True, current=current, dirty=dirty, branches=names)


def register_repository_routes(app: FastAPI, deps: AppDeps) -> None:
    store = deps.store

    def _guard() -> None:
        if not coding_features_enabled():
            raise HTTPException(status_code=404, detail="Coding features are disabled.")

    def _require(repository_id: str) -> Repository:
        repository = store.get_repository(repository_id)
        if repository is None:
            raise HTTPException(status_code=404, detail="Repository not found.")
        if not Path(repository.path).is_dir():
            raise HTTPException(
                status_code=409, detail=f"Folder is missing: {repository.path}"
            )
        return repository

    @app.get("/v1/repositories", response_model=RepositoryList)
    async def list_repositories() -> RepositoryList:
        _guard()

        def _load() -> list[Repository]:
            return [_with_disk_state(row) for row in store.list_repositories()]

        return RepositoryList(data=await asyncio.to_thread(_load))

    @app.post("/v1/repositories", response_model=Repository, status_code=201)
    async def add_repository(payload: AddRepositoryRequest) -> Repository:
        """Register a folder, or mark a known one as most recently used."""
        _guard()

        def _add() -> Repository:
            folder = _resolve_folder(payload.path)
            return _with_disk_state(store.upsert_repository(str(folder)))

        return await asyncio.to_thread(_add)

    @app.post("/v1/repositories/clone", response_model=Repository, status_code=201)
    async def clone_repository(payload: CloneRepositoryRequest) -> Repository:
        """Clone a git URL onto the server's machine and register it.

        This is how a repository gets onto a remote machine: in a window
        connected over SSH the server is that machine, so the clone lands
        there, not on the laptop showing the window.
        """
        _guard()

        def _run() -> Repository:
            dest = _clone(payload.url, payload.parent)
            return _with_disk_state(store.upsert_repository(str(dest.resolve())))

        return await asyncio.to_thread(_run)

    @app.delete("/v1/repositories/{repository_id}")
    async def remove_repository(repository_id: str) -> dict[str, bool]:
        """Forget the repository. Files on disk are not touched."""
        _guard()
        removed = await asyncio.to_thread(store.delete_repository, repository_id)
        if not removed:
            raise HTTPException(status_code=404, detail="Repository not found.")
        return {"removed": True}

    @app.get(
        "/v1/repositories/{repository_id}/branches", response_model=RepositoryBranches
    )
    async def repository_branches(repository_id: str) -> RepositoryBranches:
        _guard()

        def _load() -> RepositoryBranches:
            return _branches(Path(_require(repository_id).path))

        return await asyncio.to_thread(_load)

    @app.post(
        "/v1/repositories/{repository_id}/branch", response_model=RepositoryBranches
    )
    async def switch_repository_branch(
        repository_id: str, payload: SwitchRepositoryBranchRequest
    ) -> RepositoryBranches:
        """Check out a branch in the repository's working folder."""
        _guard()
        name = payload.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="Branch name is required.")

        def _switch() -> RepositoryBranches:
            path = Path(_require(repository_id).path)
            if not GitRepo(path).is_repo():
                raise HTTPException(status_code=400, detail="This folder is not a git repository.")
            try:
                GitRepo(path).switch(name, create=payload.create)
            except GitError as exc:
                # Git refuses when local changes would be overwritten. Pass
                # its message through so the user knows what to commit or stash.
                raise HTTPException(status_code=409, detail=str(exc)) from exc
            return _branches(path)

        return await asyncio.to_thread(_switch)
