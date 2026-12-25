"""Path helpers and shared protocol/constants for sandbox sync."""

from __future__ import annotations

import hashlib
import subprocess
from collections.abc import Iterable, Sequence
from pathlib import Path
from typing import Any, Protocol

WORKSPACE_REMOTE_ROOT = "/workspace"
SKILLS_REMOTE_ROOT = "/skills"

_IGNORE_DIR_NAMES = frozenset(
    {".git", "__pycache__", ".venv", "node_modules", ".pytest_cache", ".mypy_cache"}
)
_IGNORE_FILE_NAMES = frozenset({".DS_Store", "Thumbs.db"})
# Most files a single pull will list. Past this the listing is cut short.
REMOTE_LISTING_LIMIT = 5000

# Cap single upload batches to keep Modal FS calls bounded.
UPLOAD_BATCH_SIZE = 40


class SupportsUploadDownload(Protocol):
    def upload_files(self, files: list[tuple[str, bytes]]) -> Any: ...

    def download_files(self, paths: list[str]) -> Any: ...

    def execute(self, command: str, *, timeout: int | None = None) -> Any: ...


def should_skip_path(path: Path, *, root: Path) -> bool:
    try:
        rel = path.relative_to(root)
    except ValueError:
        return True
    if any(part in _IGNORE_DIR_NAMES for part in rel.parts[:-1]):
        return True
    if path.name in _IGNORE_FILE_NAMES or path.name in _IGNORE_DIR_NAMES:
        return True
    return False


def content_hash(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def is_git_checkout(root: Path) -> bool:
    """True when ``root`` is the top of a git working tree.

    ``.git`` is a directory in a normal clone and a file in a worktree.
    """
    return (root / ".git").exists()


def git_listed_files(root: Path) -> list[Path] | None:
    """Files git counts as part of the working tree, or None if git cannot say.

    That is tracked files plus new files git does not ignore. Anything matched
    by ``.gitignore`` (secrets such as ``.env``, build output, datasets) is left
    out, so it is never uploaded to a cloud sandbox.
    """
    if not is_git_checkout(root):
        return None
    try:
        proc = subprocess.run(
            [
                "git",
                "-C",
                str(root),
                "ls-files",
                "-z",
                "--cached",
                "--others",
                "--exclude-standard",
            ],
            capture_output=True,
            timeout=60,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if proc.returncode != 0:
        return None
    files: list[Path] = []
    for raw in proc.stdout.split(b"\0"):
        if not raw:
            continue
        path = root / raw.decode("utf-8", errors="surrogateescape")
        # A tracked file deleted on disk is still listed; skip it.
        if path.is_file():
            files.append(path)
    return files


def git_ignored(root: Path, relative_paths: Sequence[str]) -> set[str]:
    """The subset of ``relative_paths`` that git ignores in this checkout."""
    if not relative_paths or not is_git_checkout(root):
        return set()
    try:
        proc = subprocess.run(
            ["git", "-C", str(root), "check-ignore", "-z", "--stdin"],
            input="\0".join(relative_paths).encode("utf-8", errors="surrogateescape"),
            capture_output=True,
            timeout=60,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return set()
    # 0: some paths are ignored. 1: none are. Anything else is a git error.
    if proc.returncode != 0:
        return set()
    return {
        raw.decode("utf-8", errors="surrogateescape")
        for raw in proc.stdout.split(b"\0")
        if raw
    }


def iter_local_files(root: Path) -> list[Path]:
    root = root.expanduser().resolve()
    if not root.is_dir():
        return []
    listed = git_listed_files(root)
    if listed is not None:
        return [path for path in listed if not should_skip_path(path, root=root)]
    files: list[Path] = []
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        if should_skip_path(path, root=root):
            continue
        files.append(path)
    return files


def remote_workspace_path(rel_posix: str, *, remote_root: str = WORKSPACE_REMOTE_ROOT) -> str:
    cleaned = rel_posix.replace("\\", "/").lstrip("/")
    if ".." in cleaned.split("/"):
        raise ValueError(f"Unsafe relative path: {rel_posix!r}")
    return f"{remote_root.rstrip('/')}/{cleaned}" if cleaned else remote_root.rstrip("/")


def local_rel_from_remote(
    remote_path: str, *, remote_root: str = WORKSPACE_REMOTE_ROOT
) -> str | None:
    prefix = remote_root.rstrip("/") + "/"
    if remote_path == remote_root.rstrip("/"):
        return ""
    if not remote_path.startswith(prefix):
        return None
    return remote_path[len(prefix) :]


def skip_remote_relative(rel_posix: str) -> bool:
    """Same ignore rules as the upload, applied to a path inside the sandbox."""
    parts = rel_posix.split("/")
    return any(part in _IGNORE_DIR_NAMES for part in parts) or (
        parts[-1] in _IGNORE_FILE_NAMES
    )


def remote_find_command(remote_root: str, *, limit: int) -> str:
    """List sandbox files, not descending into dependency or cache folders.

    Pruning on the sandbox side matters: a single ``npm install`` writes tens
    of thousands of files, which would otherwise crowd real changes out of the
    listing.
    """
    names = " -o ".join(f"-name {name}" for name in sorted(_IGNORE_DIR_NAMES))
    return (
        f"find {remote_root} \\( {names} \\) -prune -o -type f -print "
        f"2>/dev/null | head -n {limit}"
    )


def chunked(items: Sequence[Any], size: int) -> Iterable[Sequence[Any]]:
    for i in range(0, len(items), size):
        yield items[i : i + size]


def execute_output(result: Any) -> str:
    if result is None:
        return ""
    if isinstance(result, str):
        return result
    output = getattr(result, "output", None)
    if output is not None:
        return str(output)
    if isinstance(result, dict):
        return str(result.get("output") or "")
    return str(result)
