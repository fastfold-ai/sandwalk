"""Upload local workspace/skills content into a sandbox."""

from __future__ import annotations

import logging
from collections.abc import Sequence
from pathlib import Path

from .paths import (
    SKILLS_REMOTE_ROOT,
    UPLOAD_BATCH_SIZE,
    WORKSPACE_REMOTE_ROOT,
    SupportsUploadDownload,
    chunked,
    content_hash,
    git_ignored,
    iter_local_files,
    remote_workspace_path,
    should_skip_path,
)

logger = logging.getLogger(__name__)


def ensure_remote_directories(
    backend: SupportsUploadDownload,
    remote_paths: Sequence[str],
    *,
    timeout: int = 60,
) -> None:
    """Create parent directories for remote file paths (Modal upload often needs them)."""
    parents: set[str] = set()
    for remote in remote_paths:
        cleaned = str(remote).replace("\\", "/").strip()
        if not cleaned.startswith("/"):
            continue
        parent = str(Path(cleaned).parent)
        while parent and parent != "/" and parent not in parents:
            parents.add(parent)
            parent = str(Path(parent).parent)
    if not parents:
        return
    # Shortest first so parents exist before children.
    ordered = " ".join(f"'{p}'" for p in sorted(parents, key=lambda p: (p.count("/"), p)))
    try:
        backend.execute(f"mkdir -p {ordered}", timeout=timeout)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Remote mkdir failed: %s", exc)


def push_tree(
    backend: SupportsUploadDownload,
    local_root: str | Path,
    *,
    remote_root: str = WORKSPACE_REMOTE_ROOT,
    manifest: dict[str, str] | None = None,
) -> int:
    """Upload local workspace files into the sandbox. Returns file count.

    In a git checkout only files git counts as part of the tree are sent;
    ignored files stay on this machine. ``manifest`` records a hash of what
    was sent per relative path, so a later pull can tell which files the
    sandbox changed.
    """
    root = Path(local_root).expanduser().resolve()
    files = iter_local_files(root)
    payload: list[tuple[str, bytes]] = []
    for path in files:
        rel = path.relative_to(root).as_posix()
        remote = remote_workspace_path(rel, remote_root=remote_root)
        try:
            data = path.read_bytes()
        except OSError as exc:
            logger.warning("Skipping unreadable workspace file %s: %s", path, exc)
            continue
        payload.append((remote, data))
        if manifest is not None:
            manifest[rel] = content_hash(data)
    if not payload:
        return 0
    ensure_remote_directories(backend, [path for path, _ in payload])
    uploaded = 0
    for batch in chunked(payload, UPLOAD_BATCH_SIZE):
        backend.upload_files(list(batch))
        uploaded += len(batch)
    return uploaded


def push_changed(
    backend: SupportsUploadDownload,
    local_root: str | Path,
    *,
    manifest: dict[str, str],
    remote_root: str = WORKSPACE_REMOTE_ROOT,
) -> int:
    """Upload local files that are new or edited since the last sync.

    A sandbox keeps running between turns. Files the user or a host tool
    changed in that time are not in it yet, so the next turn would read old
    content. ``manifest`` holds the hash of each file as last sent or
    received; anything that differs is uploaded. Files deleted locally are
    left in the sandbox.
    """
    root = Path(local_root).expanduser().resolve()
    payload: list[tuple[str, bytes]] = []
    hashes: dict[str, str] = {}
    for path in iter_local_files(root):
        rel = path.relative_to(root).as_posix()
        try:
            data = path.read_bytes()
        except OSError as exc:
            logger.warning("Skipping unreadable workspace file %s: %s", path, exc)
            continue
        digest = content_hash(data)
        if manifest.get(rel) == digest:
            continue
        payload.append((remote_workspace_path(rel, remote_root=remote_root), data))
        hashes[rel] = digest
    if not payload:
        return 0
    ensure_remote_directories(backend, [path for path, _ in payload])
    for batch in chunked(payload, UPLOAD_BATCH_SIZE):
        backend.upload_files(list(batch))
    manifest.update(hashes)
    return len(payload)


def push_paths(
    backend: SupportsUploadDownload,
    local_root: str | Path,
    relative_paths: Sequence[str],
    *,
    remote_root: str = WORKSPACE_REMOTE_ROOT,
    manifest: dict[str, str] | None = None,
) -> int:
    """Upload specific relative paths from the local workspace."""
    root = Path(local_root).expanduser().resolve()
    candidates: list[tuple[str, Path]] = []
    for rel in relative_paths:
        cleaned = str(rel).replace("\\", "/").lstrip("/")
        if not cleaned or ".." in cleaned.split("/"):
            continue
        path = (root / cleaned).resolve()
        if not path.is_file() or not path.is_relative_to(root):
            continue
        if should_skip_path(path, root=root):
            continue
        candidates.append((cleaned, path))
    ignored = git_ignored(root, [rel for rel, _ in candidates])
    payload: list[tuple[str, bytes]] = []
    for cleaned, path in candidates:
        if cleaned in ignored:
            continue
        data = path.read_bytes()
        payload.append((remote_workspace_path(cleaned, remote_root=remote_root), data))
        if manifest is not None:
            manifest[cleaned] = content_hash(data)
    if not payload:
        return 0
    ensure_remote_directories(backend, [path for path, _ in payload])
    backend.upload_files(payload)
    return len(payload)


def seed_skills(
    backend: SupportsUploadDownload,
    skill_source_dirs: Sequence[str | Path],
    *,
    remote_root: str = SKILLS_REMOTE_ROOT,
) -> int:
    """Copy host skill trees into Modal ``/skills/``. Later dirs overwrite earlier names."""
    payload: list[tuple[str, bytes]] = []
    for source in skill_source_dirs:
        src = Path(source).expanduser().resolve()
        if not src.is_dir():
            continue
        for path in src.rglob("*"):
            if not path.is_file():
                continue
            if should_skip_path(path, root=src):
                continue
            rel = path.relative_to(src).as_posix()
            # Preserve skill folder name under /skills/<name>/...
            remote = f"{remote_root.rstrip('/')}/{rel}"
            try:
                payload.append((remote, path.read_bytes()))
            except OSError as exc:
                logger.warning("Skipping unreadable skill file %s: %s", path, exc)
    if not payload:
        return 0
    ensure_remote_directories(backend, [path for path, _ in payload])
    uploaded = 0
    for batch in chunked(payload, UPLOAD_BATCH_SIZE):
        backend.upload_files(list(batch))
        uploaded += len(batch)
    return uploaded
