"""Download sandbox workspace content back to the local workspace."""

from __future__ import annotations

import logging
from pathlib import Path

from .paths import (
    REMOTE_LISTING_LIMIT,
    UPLOAD_BATCH_SIZE,
    WORKSPACE_REMOTE_ROOT,
    SupportsUploadDownload,
    chunked,
    content_hash,
    execute_output,
    git_ignored,
    local_rel_from_remote,
    remote_find_command,
    skip_remote_relative,
)

logger = logging.getLogger(__name__)


def list_remote_files(
    backend: SupportsUploadDownload,
    *,
    remote_root: str = WORKSPACE_REMOTE_ROOT,
) -> list[str]:
    """List files under remote_root, leaving out dependency and cache folders."""
    # Ask for one more than the limit so a cut-short listing can be noticed.
    cmd = remote_find_command(remote_root, limit=REMOTE_LISTING_LIMIT + 1)
    result = backend.execute(cmd, timeout=120)
    lines = [ln.strip() for ln in execute_output(result).splitlines() if ln.strip()]
    paths: list[str] = []
    for line in lines:
        rel = local_rel_from_remote(line, remote_root=remote_root)
        if not rel or skip_remote_relative(rel):
            continue
        paths.append(line)
    if len(paths) > REMOTE_LISTING_LIMIT:
        logger.warning(
            "Sandbox workspace has more than %d files; only the first %d are "
            "copied back. Files past that stay in the sandbox.",
            REMOTE_LISTING_LIMIT,
            REMOTE_LISTING_LIMIT,
        )
        paths = paths[:REMOTE_LISTING_LIMIT]
    return paths


def pull_tree(
    backend: SupportsUploadDownload,
    local_root: str | Path,
    *,
    remote_root: str = WORKSPACE_REMOTE_ROOT,
    manifest: dict[str, str] | None = None,
) -> int:
    """Copy files the sandbox changed into the local workspace.

    Returns how many files were written. Three kinds of file are left alone:

    - Dependency and cache folders (``node_modules``, ``.venv``, ...), and in
      a git checkout anything ``.gitignore`` matches. Those belong to the
      sandbox and would only pollute the repository.
    - Files the sandbox did not change since the last sync, when a
      ``manifest`` from ``push_tree`` is given. Without this, a file edited
      locally during a run was overwritten with the older copy the sandbox
      still held.
    - Files whose content already matches, so nothing is rewritten for no
      reason.
    """
    root = Path(local_root).expanduser().resolve()
    root.mkdir(parents=True, exist_ok=True)
    remote_paths = list_remote_files(backend, remote_root=remote_root)
    if not remote_paths:
        return 0
    rel_by_remote: dict[str, str] = {}
    for remote in remote_paths:
        rel = local_rel_from_remote(remote, remote_root=remote_root)
        if rel is None or rel == "" or ".." in rel.split("/"):
            continue
        rel_by_remote[remote] = rel
    ignored = git_ignored(root, list(rel_by_remote.values()))
    wanted = [remote for remote, rel in rel_by_remote.items() if rel not in ignored]
    written = 0
    for batch in chunked(wanted, UPLOAD_BATCH_SIZE):
        responses = backend.download_files(list(batch))
        for item in responses or []:
            path = getattr(item, "path", None)
            content = getattr(item, "content", None)
            error = getattr(item, "error", None)
            if isinstance(item, dict):
                path = item.get("path", path)
                content = item.get("content", content)
                error = item.get("error", error)
            if error or path is None or content is None:
                continue
            rel = rel_by_remote.get(str(path))
            if rel is None:
                continue
            dest = (root / rel).resolve()
            if not dest.is_relative_to(root):
                continue
            data = content if isinstance(content, (bytes, bytearray)) else bytes(content)
            digest = content_hash(bytes(data))
            if manifest is not None:
                unchanged_in_sandbox = manifest.get(rel) == digest
                manifest[rel] = digest
                if unchanged_in_sandbox:
                    continue
            if dest.is_file():
                try:
                    if dest.read_bytes() == data:
                        continue
                except OSError:
                    pass
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
            written += 1
    return written
