"""Git status, branches, commit, push, diffs, worktrees."""

from __future__ import annotations

import asyncio
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query
from pydantic import Field

from agent.coding_agents.flag import coding_features_enabled
from agent_server.app_deps import AppDeps
from agent_server.git_service.checkpoints import (
    commits_diff,
    diff_scope,
    list_commits,
    revert_to_checkpoint,
)
from agent_server.git_service.repo import GitError, GitRepo
from agent_server.git_service.worktrees import create_worktree, remove_worktree, rename_branch
from agent_server.models.base import ApiModel


class CommitRequest(ApiModel):
    message: str
    paths: list[str] | None = None


class BranchRequest(ApiModel):
    name: str
    create: bool = False


class PushRequest(ApiModel):
    remote: str = "origin"
    branch: str | None = None


class WorktreeRequest(ApiModel):
    base_branch: str | None = None


class RevertRequest(ApiModel):
    run_id: str
    restore_files: bool = False


def _cwd_for(store: Any, session_id: str) -> str:
    session = store.get_session(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found.")
    cwd = session.worktree_path or session.workspace_path
    if not cwd:
        raise HTTPException(status_code=400, detail="Session has no workspace folder.")
    return cwd


def register_git_routes(app: FastAPI, deps: AppDeps) -> None:
    store = deps.store

    def _guard() -> None:
        if not coding_features_enabled():
            raise HTTPException(status_code=404, detail="Coding features are disabled.")

    @app.get("/v1/sessions/{session_id}/git/status")
    async def git_status(session_id: str) -> dict[str, Any]:
        _guard()
        cwd = await asyncio.to_thread(_cwd_for, store, session_id)
        try:
            status = await asyncio.to_thread(GitRepo(cwd).status)
        except GitError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return status.to_payload()

    @app.get("/v1/sessions/{session_id}/git/branches")
    async def git_branches(session_id: str) -> dict[str, Any]:
        _guard()
        cwd = await asyncio.to_thread(_cwd_for, store, session_id)
        try:
            branches = await asyncio.to_thread(GitRepo(cwd).branches)
        except GitError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"branches": branches}

    @app.post("/v1/sessions/{session_id}/git/branch")
    async def git_switch(session_id: str, payload: BranchRequest) -> dict[str, Any]:
        _guard()
        cwd = await asyncio.to_thread(_cwd_for, store, session_id)
        try:
            await asyncio.to_thread(GitRepo(cwd).switch, payload.name, create=payload.create)
            status = await asyncio.to_thread(GitRepo(cwd).status)
        except GitError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return status.to_payload()

    @app.post("/v1/sessions/{session_id}/git/commit")
    async def git_commit(session_id: str, payload: CommitRequest) -> dict[str, str]:
        _guard()
        cwd = await asyncio.to_thread(_cwd_for, store, session_id)
        try:
            sha = await asyncio.to_thread(GitRepo(cwd).commit, payload.message, paths=payload.paths)
        except GitError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"sha": sha}

    @app.post("/v1/sessions/{session_id}/git/push")
    async def git_push(session_id: str, payload: PushRequest) -> dict[str, str]:
        _guard()
        cwd = await asyncio.to_thread(_cwd_for, store, session_id)
        try:
            out = await asyncio.to_thread(
                GitRepo(cwd).push, remote=payload.remote, branch=payload.branch
            )
        except GitError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"output": out}

    @app.get("/v1/sessions/{session_id}/git/diff")
    async def git_diff(
        session_id: str,
        scope: Literal[
            "uncommitted", "staged", "unstaged", "branch", "all", "turn", "latest-turn", "commits"
        ] = Query(default="uncommitted"),
        run_id: str | None = Query(default=None, alias="runId"),
        shas: str | None = Query(default=None),
    ) -> dict[str, str]:
        _guard()
        session = await asyncio.to_thread(store.get_session, session_id)
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found.")
        cwd = session.worktree_path or session.workspace_path
        if not cwd:
            raise HTTPException(status_code=400, detail="Session has no workspace folder.")
        if scope == "commits":
            chosen = [sha.strip() for sha in (shas or "").split(",") if sha.strip()]
            text = await asyncio.to_thread(commits_diff, cwd, chosen)
            return {"diff": text, "scope": scope}
        text = await asyncio.to_thread(
            diff_scope,
            cwd,
            scope=scope,
            session_id=session_id,
            run_id=run_id,
            base_branch=session.base_branch,
        )
        return {"diff": text, "scope": scope}

    @app.get("/v1/sessions/{session_id}/git/commits")
    async def git_commits(session_id: str) -> dict[str, Any]:
        """Commits on this branch since it left its base, with line counts."""
        _guard()
        session = await asyncio.to_thread(store.get_session, session_id)
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found.")
        cwd = session.worktree_path or session.workspace_path
        if not cwd:
            raise HTTPException(status_code=400, detail="Session has no workspace folder.")
        commits = await asyncio.to_thread(list_commits, cwd, base_branch=session.base_branch)
        return {"commits": commits}

    @app.post("/v1/sessions/{session_id}/git/worktree")
    async def git_worktree(session_id: str, payload: WorktreeRequest) -> dict[str, Any]:
        _guard()
        session = await asyncio.to_thread(store.get_session, session_id)
        if session is None or not session.workspace_path:
            raise HTTPException(status_code=400, detail="Session has no workspace folder.")
        dest, branch = await asyncio.to_thread(
            create_worktree,
            session.workspace_path,
            session_id=session_id,
            base_branch=payload.base_branch,
        )
        await asyncio.to_thread(
            store.update_session_coding,
            session_id,
            workspace_mode="worktree",
            worktree_path=str(dest),
            branch=branch,
            base_branch=payload.base_branch,
        )
        return {"path": str(dest), "branch": branch}

    @app.delete("/v1/sessions/{session_id}/git/worktree")
    async def git_worktree_remove(session_id: str, force: bool = False) -> dict[str, bool]:
        _guard()
        session = await asyncio.to_thread(store.get_session, session_id)
        if session is None or not session.worktree_path or not session.workspace_path:
            raise HTTPException(status_code=400, detail="Session has no worktree.")
        await asyncio.to_thread(
            remove_worktree, session.workspace_path, session.worktree_path, force=force
        )
        await asyncio.to_thread(
            store.update_session_coding,
            session_id,
            workspace_mode="local",
            worktree_path=None,
            branch=None,
        )
        return {"removed": True}

    @app.post("/v1/sessions/{session_id}/git/rename-branch")
    async def git_rename(session_id: str, payload: BranchRequest) -> dict[str, str]:
        _guard()
        cwd = await asyncio.to_thread(_cwd_for, store, session_id)
        await asyncio.to_thread(rename_branch, cwd, payload.name)
        await asyncio.to_thread(store.update_session_coding, session_id, branch=payload.name)
        return {"branch": payload.name}

    @app.post("/v1/sessions/{session_id}/git/revert")
    async def git_revert(session_id: str, payload: RevertRequest) -> dict[str, bool]:
        _guard()
        cwd = await asyncio.to_thread(_cwd_for, store, session_id)
        try:
            await asyncio.to_thread(
                revert_to_checkpoint,
                cwd,
                session_id=session_id,
                run_id=payload.run_id,
                restore_files=payload.restore_files,
            )
        except GitError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        return {"reverted": True}
