"""Managed git worktrees for coding threads."""

from __future__ import annotations

import secrets
from pathlib import Path

from agent_server.git_service.repo import GitRepo, run_git

WORKTREES_ROOT = Path.home() / ".sandwalk" / "worktrees"


def worktree_branch_name() -> str:
    return f"sandwalk/{secrets.token_hex(4)}"


def create_worktree(
    repo_cwd: str,
    *,
    session_id: str,
    base_branch: str | None = None,
) -> tuple[Path, str]:
    repo = GitRepo(repo_cwd)
    root = repo.root()
    branch = worktree_branch_name()
    dest = WORKTREES_ROOT / root.name / session_id
    dest.parent.mkdir(parents=True, exist_ok=True)
    args = ["worktree", "add", "-b", branch, str(dest)]
    if base_branch:
        args.append(base_branch)
    run_git(root, *args)
    return dest, branch


def remove_worktree(repo_cwd: str, worktree_path: str, *, force: bool = False) -> None:
    repo = GitRepo(repo_cwd)
    args = ["worktree", "remove"]
    if force:
        args.append("--force")
    args.append(worktree_path)
    run_git(repo.root(), *args)


def rename_branch(worktree_path: str, new_name: str) -> None:
    run_git(worktree_path, "branch", "-m", new_name)
