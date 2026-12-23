"""GitHub access: saved token, then GH_TOKEN, then ``gh auth token``."""

from __future__ import annotations

import json
import os
import subprocess
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

TOKEN_PATH = Path.home() / ".sandwalk" / "github-token"


class GitHubError(RuntimeError):
    pass


def save_github_token(token: str) -> None:
    TOKEN_PATH.parent.mkdir(parents=True, exist_ok=True)
    TOKEN_PATH.write_text(token.strip() + "\n", encoding="utf-8")
    TOKEN_PATH.chmod(0o600)


def resolve_github_token() -> str | None:
    if TOKEN_PATH.is_file():
        saved = TOKEN_PATH.read_text(encoding="utf-8").strip()
        if saved:
            return saved
    for key in ("GH_TOKEN", "GITHUB_TOKEN"):
        value = (os.environ.get(key) or "").strip()
        if value:
            return value
    try:
        proc = subprocess.run(
            ["gh", "auth", "token"],
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError:
        return None
    token = (proc.stdout or "").strip()
    return token or None


class GitHubClient:
    def __init__(self, token: str | None = None) -> None:
        self.token = token or resolve_github_token()

    def _request(self, method: str, path: str, body: dict[str, Any] | None = None) -> Any:
        if not self.token:
            raise GitHubError("GitHub is not signed in. Set a token or run gh auth login.")
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(
            f"https://api.github.com{path}",
            data=data,
            method=method,
            headers={
                "Accept": "application/vnd.github+json",
                "Authorization": f"Bearer {self.token}",
                "User-Agent": "sandwalk",
                "X-GitHub-Api-Version": "2022-11-28",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = resp.read().decode("utf-8")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise GitHubError(f"GitHub {exc.code}: {detail}") from exc
        return json.loads(raw) if raw else {}

    def viewer(self) -> dict[str, Any]:
        return self._request("GET", "/user")

    def list_repos(self, query: str = "") -> list[dict[str, Any]]:
        rows = self._request("GET", "/user/repos?per_page=50&sort=updated")
        if not isinstance(rows, list):
            return []
        q = query.strip().lower()
        out = []
        for row in rows:
            name = str(row.get("full_name") or "")
            if q and q not in name.lower():
                continue
            out.append(
                {
                    "fullName": name,
                    "cloneUrl": row.get("clone_url"),
                    "private": bool(row.get("private")),
                    "description": row.get("description"),
                }
            )
        return out

    def create_repo(self, name: str, *, private: bool = True) -> dict[str, Any]:
        return self._request("POST", "/user/repos", {"name": name, "private": private, "auto_init": False})

    def create_pull(
        self,
        owner: str,
        repo: str,
        *,
        title: str,
        head: str,
        base: str,
        body: str = "",
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/repos/{owner}/{repo}/pulls",
            {"title": title, "head": head, "base": base, "body": body},
        )
