"""Per-turn checkpoints stored as hidden git refs.

Nothing is committed onto the user's branch. Refs live under
``refs/sandwalk/checkpoints/<session>/<run>``.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

from agent_server.git_service.repo import GitError, GitRepo, run_git

REF_PREFIX = "refs/sandwalk/checkpoints"


def _ref(session_id: str, run_id: str) -> str:
    safe_session = session_id.replace("/", "_")
    safe_run = run_id.replace("/", "_")
    return f"{REF_PREFIX}/{safe_session}/{safe_run}"


def capture_checkpoint(cwd: str, *, session_id: str, run_id: str) -> str | None:
    repo = GitRepo(cwd)
    if not repo.is_repo():
        return None
    root = repo.root()
    fd, index_path = tempfile.mkstemp(prefix="sandwalk-index-")
    os.close(fd)
    # Git rejects a zero-byte index; start from a missing file so it writes a fresh one.
    os.unlink(index_path)
    env = os.environ.copy()
    env["GIT_INDEX_FILE"] = index_path
    try:
        run_git(root, "add", "-A", env=env)
        tree = run_git(root, "write-tree", env=env).strip()
        parent = run_git(root, "rev-parse", "HEAD", check=False).strip()
        args = ["commit-tree", tree, "-m", f"sandwalk checkpoint {session_id} {run_id}"]
        if parent:
            args.extend(["-p", parent])
        commit = run_git(root, *args, env=env).strip()
        run_git(root, "update-ref", _ref(session_id, run_id), commit)
        return commit
    except GitError:
        return None
    finally:
        try:
            os.unlink(index_path)
        except OSError:
            pass


def checkpoint_commit(cwd: str, *, session_id: str, run_id: str) -> str | None:
    try:
        return run_git(cwd, "rev-parse", _ref(session_id, run_id)).strip()
    except GitError:
        return None


def diff_scope(
    cwd: str,
    *,
    scope: str,
    session_id: str | None = None,
    run_id: str | None = None,
    base_branch: str | None = None,
) -> str:
    repo = GitRepo(cwd)
    if not repo.is_repo():
        return ""
    if scope == "uncommitted":
        unstaged = repo.diff()
        staged = repo.diff("--cached")
        untracked = _untracked_diff(repo)
        return "\n".join(part for part in (staged, unstaged, untracked) if part)
    if scope in {"turn", "latest-turn"} and session_id and run_id:
        commit = checkpoint_commit(cwd, session_id=session_id, run_id=run_id)
        if not commit:
            return ""
        parent = run_git(cwd, "rev-parse", f"{commit}^", check=False).strip()
        if not parent or parent == commit:
            return run_git(cwd, "show", "--pretty=format:", commit, check=False)
        return run_git(cwd, "diff", parent, commit, check=False)
    if scope == "branch":
        base = base_branch or "main"
        return run_git(cwd, "diff", f"{base}...HEAD", check=False)
    if scope == "commits":
        return run_git(cwd, "log", "-n", "100", "--oneline", check=False)
    return repo.diff()


def revert_to_checkpoint(
    cwd: str,
    *,
    session_id: str,
    run_id: str,
    restore_files: bool,
) -> None:
    if not restore_files:
        return
    commit = checkpoint_commit(cwd, session_id=session_id, run_id=run_id)
    if not commit:
        raise GitError("No checkpoint for that turn")
    status = GitRepo(cwd).status()
    if status.dirty:
        raise GitError("Refusing to restore files while the tree has uncommitted changes")
    run_git(cwd, "checkout", commit, "--", ".")


def _untracked_diff(repo: GitRepo) -> str:
    out = run_git(repo.cwd, "ls-files", "--others", "--exclude-standard")
    chunks: list[str] = []
    for path in out.splitlines():
        path = path.strip()
        if not path:
            continue
        chunks.append(
            run_git(repo.cwd, "diff", "--no-index", "--", "/dev/null", path, check=False)
        )
    return "\n".join(chunks)
