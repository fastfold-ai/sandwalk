"""Thin git CLI wrapper. All commands run in a repo cwd."""

from __future__ import annotations

import subprocess
from dataclasses import dataclass
from pathlib import Path


class GitError(RuntimeError):
    pass


def run_git(
    cwd: str | Path, *args: str, check: bool = True, env: dict[str, str] | None = None
) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )
    if check and proc.returncode != 0:
        raise GitError((proc.stderr or proc.stdout or "git failed").strip())
    return proc.stdout


@dataclass
class GitStatus:
    branch: str | None
    detached: bool
    dirty: bool
    ahead: int
    behind: int
    files: list[dict[str, str]]
    origin_url: str | None = None

    def to_payload(self) -> dict[str, object]:
        return {
            "branch": self.branch,
            "detached": self.detached,
            "dirty": self.dirty,
            "ahead": self.ahead,
            "behind": self.behind,
            "files": self.files,
            "originUrl": self.origin_url,
        }


class GitRepo:
    def __init__(self, cwd: str | Path) -> None:
        self.cwd = Path(cwd)

    def is_repo(self) -> bool:
        try:
            out = run_git(self.cwd, "rev-parse", "--is-inside-work-tree")
        except GitError:
            return False
        return out.strip() == "true"

    def root(self) -> Path:
        return Path(run_git(self.cwd, "rev-parse", "--show-toplevel").strip())

    def status(self) -> GitStatus:
        if not self.is_repo():
            return GitStatus(
                branch=None,
                detached=False,
                dirty=False,
                ahead=0,
                behind=0,
                files=[],
                origin_url=None,
            )
        branch = None
        detached = False
        try:
            branch = run_git(self.cwd, "symbolic-ref", "--short", "HEAD").strip()
        except GitError:
            detached = True
            branch = run_git(self.cwd, "rev-parse", "--short", "HEAD").strip()
        porcelain = run_git(self.cwd, "status", "--porcelain=v1", "-uall")
        files = []
        for line in porcelain.splitlines():
            if len(line) < 4:
                continue
            files.append({"code": line[:2], "path": line[3:]})
        ahead = behind = 0
        try:
            counts = run_git(self.cwd, "rev-list", "--left-right", "--count", "@{upstream}...HEAD")
            left, right = counts.split()
            behind, ahead = int(left), int(right)
        except (GitError, ValueError):
            pass
        origin_url = None
        try:
            origin_url = run_git(self.cwd, "remote", "get-url", "origin").strip() or None
        except GitError:
            origin_url = None
        return GitStatus(
            branch=branch,
            detached=detached,
            dirty=bool(files),
            ahead=ahead,
            behind=behind,
            files=files,
            origin_url=origin_url,
        )

    def branches(self) -> list[str]:
        out = run_git(self.cwd, "branch", "--format=%(refname:short)")
        return [line.strip() for line in out.splitlines() if line.strip()]

    def switch(self, branch: str, *, create: bool = False) -> None:
        if create:
            run_git(self.cwd, "switch", "-c", branch)
        else:
            run_git(self.cwd, "switch", branch)

    def commit(self, message: str, *, paths: list[str] | None = None) -> str:
        if paths:
            run_git(self.cwd, "add", "--", *paths)
        else:
            run_git(self.cwd, "add", "-A")
        run_git(self.cwd, "commit", "-m", message)
        return run_git(self.cwd, "rev-parse", "HEAD").strip()

    def push(self, *, remote: str = "origin", branch: str | None = None) -> str:
        args = ["push", "-u", remote]
        if branch:
            args.append(branch)
        return run_git(self.cwd, *args)

    def diff(self, *args: str) -> str:
        return run_git(self.cwd, "diff", *args, check=False)

    def init(self) -> None:
        run_git(self.cwd, "init")
        run_git(self.cwd, "checkout", "-b", "main", check=False)
