"""Continue a chat on another machine.

A chat lives on one Sandwalk server. To continue it on a machine reached over
SSH, this server packs the chat into a bundle and the server on that machine
unpacks it:

* the messages, so the transcript and the model's context carry over;
* for a git checkout with an ``origin`` remote, the URL, the branch, the
  newest commit that ``origin`` already has, and one patch holding everything
  after that commit: commits not pushed yet, uncommitted edits and new files.

The other machine clones the URL, checks out that commit and applies the
patch. Nothing is pushed and the source chat is left as it is.
"""

from __future__ import annotations

import base64
import os
import socket
import subprocess
import tempfile
from datetime import datetime
from pathlib import Path
from typing import Any

from agent_server.git_service.repo import GitError, GitRepo, run_git

BUNDLE_VERSION = 1
#: A patch above this size is left out, and the bundle says so.
MAX_PATCH_BYTES = 50 * 1024 * 1024


def _git_bytes(cwd: Path, *args: str, env: dict[str, str] | None = None) -> bytes:
    proc = subprocess.run(
        ["git", *args], cwd=str(cwd), capture_output=True, env=env, check=False
    )
    if proc.returncode != 0:
        raise GitError(proc.stderr.decode("utf-8", "replace").strip() or "git failed")
    return proc.stdout


def _pushed_base(root: Path) -> tuple[str | None, int]:
    """Newest commit of HEAD that ``origin`` has, and how many are not pushed."""
    listing = run_git(
        root, "rev-list", "--boundary", "HEAD", "--not", "--remotes=origin", check=False
    ).split()
    unpushed = [line for line in listing if not line.startswith("-")]
    if not unpushed:
        head = run_git(root, "rev-parse", "HEAD", check=False).strip()
        on_origin = run_git(
            root, "branch", "-r", "--contains", head, "--list", "origin/*", check=False
        ).strip()
        return (head if head and on_origin else None), 0
    boundary = [line[1:] for line in listing if line.startswith("-")]
    return (boundary[0] if boundary else None), len(unpushed)


def _patch_since(root: Path, base: str) -> tuple[bytes, int]:
    """Everything in the working folder that differs from ``base``.

    A throwaway index collects tracked edits and new files (git-ignored
    files stay out) without touching what the user has staged.
    """
    with tempfile.TemporaryDirectory() as scratch:
        env = {**os.environ, "GIT_INDEX_FILE": str(Path(scratch) / "index")}
        _git_bytes(root, "add", "-A", env=env)
        names = _git_bytes(root, "diff", "--cached", "--name-only", base, env=env)
        patch = _git_bytes(
            root, "diff", "--cached", "--binary", "--full-index", base, env=env
        )
    return patch, len([line for line in names.splitlines() if line.strip()])


def describe_repository(folder: str | None) -> tuple[dict[str, Any] | None, list[str]]:
    """The repository part of a bundle, plus notes on what could not move."""
    if not folder or not Path(folder).is_dir():
        return None, ["This chat has no folder, so only the conversation moves."]
    repo = GitRepo(folder)
    if not repo.is_repo():
        return None, [
            "The folder is not a git repository, so its files stay on this machine."
        ]
    root = repo.root()
    origin = run_git(root, "remote", "get-url", "origin", check=False).strip()
    if not origin:
        return None, [
            "The repository has no origin remote to clone from, "
            "so its files stay on this machine."
        ]
    base, unpushed = _pushed_base(root)
    if not base:
        return None, [
            "Nothing from this branch is on origin yet, so the other machine "
            "cannot rebuild it. Push the branch once, then continue again."
        ]
    branch = run_git(root, "symbolic-ref", "--short", "HEAD", check=False).strip() or None
    notes: list[str] = []
    patch, changed = _patch_since(root, base)
    if len(patch) > MAX_PATCH_BYTES:
        notes.append(
            "The changes not yet on origin are too large to send, "
            "so the other machine starts from the last pushed commit."
        )
        patch, changed = b"", 0
    elif unpushed:
        notes.append(
            f"{unpushed} commit{'s' if unpushed != 1 else ''} not pushed yet "
            "arrive as uncommitted changes."
        )
    return (
        {
            "originUrl": origin,
            "branch": branch,
            "baseCommit": base,
            "changedFiles": changed,
            "unpushedCommits": unpushed,
            "patch": base64.b64encode(patch).decode("ascii") if patch else "",
        },
        notes,
    )


def build_bundle(store: Any, session_id: str) -> dict[str, Any]:
    session = store.get_session(session_id)
    if session is None:
        raise KeyError(session_id)
    repository, notes = describe_repository(
        session.worktree_path or session.workspace_path
    )
    return {
        "version": BUNDLE_VERSION,
        "sourceMachine": socket.gethostname(),
        "session": {
            "title": session.title,
            "provider": session.provider,
            "model": session.model,
        },
        "messages": [
            {
                "role": message.role,
                "content": message.content,
                "source": message.source,
                "createdAt": message.created_at.isoformat(),
            }
            for message in store.list_messages(session_id)
        ],
        "repository": repository,
        "notes": notes,
    }


def _is_clean(root: Path) -> bool:
    return not run_git(root, "status", "--porcelain=v1", check=False).strip()


def _has_commit(root: Path, commit: str) -> bool:
    proc = subprocess.run(
        ["git", "cat-file", "-e", f"{commit}^{{commit}}"],
        cwd=str(root),
        capture_output=True,
        check=False,
    )
    return proc.returncode == 0


def place_repository(root: Path, repository: dict[str, Any], *, fresh: bool) -> list[str]:
    """Put the checkout at the bundle's commit and apply its patch.

    A checkout that was already on this machine is only moved when that loses
    nothing: it must be clean, and its branch must be able to fast-forward.
    Otherwise it is left alone and the notes say so.
    """
    base = str(repository.get("baseCommit") or "")
    branch = str(repository.get("branch") or "").strip()
    patch = base64.b64decode(repository.get("patch") or "")
    own_work = (
        f"{root} on this machine has its own work, so it was left as it is "
        "and the changes from the other machine were not applied."
    )
    if not fresh and not _is_clean(root):
        return [own_work]
    if not _has_commit(root, base):
        run_git(root, "fetch", "origin", check=False)
        if not _has_commit(root, base):
            run_git(root, "fetch", "origin", base, check=False)
    if not _has_commit(root, base):
        return ["The commit this chat was on is not on origin, so files may differ."]
    try:
        if branch:
            exists = bool(
                run_git(
                    root, "rev-parse", "--verify", "--quiet", f"refs/heads/{branch}", check=False
                ).strip()
            )
            if exists:
                run_git(root, "switch", branch)
                run_git(root, "merge", "--ff-only", base)
            else:
                run_git(root, "switch", "-c", branch, base)
        else:
            run_git(root, "switch", "--detach", base)
    except GitError:
        return [own_work]
    head = run_git(root, "rev-parse", "HEAD", check=False).strip()
    if head != base:
        # The branch here is ahead of the commit the patch was made against.
        return [own_work] if patch else []
    if not patch:
        return []
    proc = subprocess.run(
        ["git", "apply", "--binary", "--whitespace=nowarn", "-"],
        cwd=str(root),
        input=patch,
        capture_output=True,
        check=False,
    )
    if proc.returncode != 0:
        detail = proc.stderr.decode("utf-8", "replace").strip().splitlines()[:1]
        return ["The changes could not be applied" + (f": {detail[0]}" if detail else ".")]
    return []


def import_bundle(
    service: Any,
    store: Any,
    bundle: dict[str, Any],
    *,
    repository_root: Path | None,
    fresh_clone: bool,
) -> tuple[Any, list[str]]:
    """Create the chat from a bundle. The caller has cloned the repository."""
    if int(bundle.get("version") or 0) != BUNDLE_VERSION:
        raise ValueError("This chat was sent by a different version of Sandwalk.")
    notes: list[str] = []
    repository = bundle.get("repository")
    if repository and repository_root is not None:
        notes.extend(place_repository(repository_root, repository, fresh=fresh_clone))
    meta = bundle.get("session") or {}
    session = service.create_session(
        title=str(meta.get("title") or "").strip() or "Continued chat",
        workspace_path=str(repository_root) if repository_root else None,
        provider=meta.get("provider"),
        model=meta.get("model"),
    )
    for message in bundle.get("messages") or []:
        created = message.get("createdAt")
        store.add_message(
            session_id=session.id,
            role=message["role"],
            content=message.get("content") or "",
            source=message.get("source"),
            created_at=datetime.fromisoformat(created) if created else None,
        )
    return store.get_session(session.id) or session, notes
