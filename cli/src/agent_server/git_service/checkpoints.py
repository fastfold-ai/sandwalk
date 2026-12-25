"""Per-turn checkpoints stored as hidden git refs.

Nothing is committed onto the user's branch. Refs live under
``refs/sandwalk/checkpoints/<session>/<run>``.
"""

from __future__ import annotations

import os
import re
import tempfile
from pathlib import Path
from typing import Any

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
        # Ref dates have one-second resolution, so two turns in the same
        # second cannot be ordered by date. This ref names the newest.
        run_git(root, "update-ref", _latest_ref(session_id), commit)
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
    if scope in {"turn", "latest-turn"} and session_id:
        commit = (
            checkpoint_commit(cwd, session_id=session_id, run_id=run_id)
            if run_id
            else latest_checkpoint(cwd, session_id=session_id)
        )
        if not commit:
            return ""
        parent = run_git(cwd, "rev-parse", f"{commit}^", check=False).strip()
        if not parent or parent == commit:
            return run_git(cwd, "show", "--pretty=format:", commit, check=False)
        return run_git(cwd, "diff", parent, commit, check=False)
    if scope == "staged":
        return repo.diff("--cached")
    if scope == "unstaged":
        return "\n".join(part for part in (repo.diff(), _untracked_diff(repo)) if part)
    if scope in {"branch", "all"}:
        # Everything since the branch left its base, committed or not, plus
        # files git does not track yet.
        base = _merge_base(cwd, base_branch)
        against_base = run_git(cwd, "diff", base, check=False) if base else repo.diff("HEAD")
        return "\n".join(part for part in (against_base, _untracked_diff(repo)) if part)
    return repo.diff()


def _merge_base(cwd: str, base_branch: str | None) -> str | None:
    for name in [base_branch, "main", "master"]:
        if not name:
            continue
        found = run_git(cwd, "merge-base", "HEAD", name, check=False).strip()
        if found:
            return found
    return None


def _latest_ref(session_id: str) -> str:
    return f"{REF_PREFIX}/{session_id.replace('/', '_')}-latest"


def latest_checkpoint(cwd: str, *, session_id: str) -> str | None:
    """The newest checkpoint this chat took."""
    found = run_git(cwd, "rev-parse", "--verify", "--quiet", _latest_ref(session_id), check=False)
    return found.strip() or None


_SHA = re.compile(r"^[0-9a-f]{4,64}$")


def list_commits(cwd: str, *, base_branch: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
    """Commits on this branch since it left its base, newest first, with counts.

    A branch with nothing of its own, such as main, lists its recent commits.
    """
    repo = GitRepo(cwd)
    if not repo.is_repo():
        return []
    base = _merge_base(cwd, base_branch)
    span = f"{base}..HEAD" if base else "HEAD"
    if base and not run_git(cwd, "rev-list", "-n1", span, check=False).strip():
        # Nothing new on this branch, as on main itself: offer recent history.
        span = "HEAD"
    out = run_git(
        cwd,
        "log",
        f"-n{max(1, min(limit, 500))}",
        "--no-merges",
        "--format=%H%x1f%h%x1f%s%x1f%ct",
        "--shortstat",
        span,
        check=False,
    )
    commits: list[dict[str, Any]] = []
    for line in out.splitlines():
        if "\x1f" in line:
            full, short, subject, when = line.split("\x1f", 3)
            commits.append(
                {
                    "sha": full,
                    "short": short,
                    "subject": subject,
                    "time": int(when or 0),
                    "added": 0,
                    "removed": 0,
                }
            )
        elif commits and ("insertion" in line or "deletion" in line):
            added = re.search(r"(\d+) insertion", line)
            removed = re.search(r"(\d+) deletion", line)
            commits[-1]["added"] = int(added.group(1)) if added else 0
            commits[-1]["removed"] = int(removed.group(1)) if removed else 0
    return commits


# Git's empty tree. Diffing against it shows a root commit, which has no parent.
_EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"


def commits_diff(cwd: str, shas: list[str]) -> str:
    """The combined change of the chosen commits, against the tree before the oldest."""
    chosen = [sha for sha in shas if _SHA.match(sha)]
    if not chosen:
        return ""
    # Order the selection the way history does, oldest first.
    ordered = [
        line.strip()
        for line in run_git(cwd, "rev-list", "--no-walk=sorted", "--reverse", *chosen, check=False).splitlines()
        if line.strip()
    ]
    if not ordered:
        return ""
    oldest, newest = ordered[0], ordered[-1]
    between = run_git(cwd, "rev-list", "--count", f"{oldest}..{newest}", check=False).strip()
    if between.isdigit() and int(between) == len(ordered) - 1:
        # A run of neighbouring commits: one diff from before the oldest.
        # The first commit in a repo has no parent, so compare with the empty tree.
        parent = run_git(cwd, "rev-parse", "--verify", "--quiet", f"{oldest}^", check=False).strip()
        return run_git(cwd, "diff", parent or _EMPTY_TREE, newest, check=False)
    # Commits picked with gaps: each one's own change, oldest first.
    return "\n".join(
        run_git(cwd, "show", "--pretty=format:", "--first-parent", sha, check=False)
        for sha in ordered
    )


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
