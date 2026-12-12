"""Bring an OpenCode key into Sandwalk without returning the secret.

OpenCode stores the key from ``opencode auth login`` in its own auth file.
Sandwalk copies it into ``llm.opencode_api_key``. Paid Zen models then use the
normal API, so tools and skills work. OpenCode rejects free models from any
client except the OpenCode app.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from agent.config import Config


def auth_file() -> Path:
    base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(base) / "opencode" / "auth.json"


def read_cli_key(path: Path | None = None) -> str | None:
    file = path or auth_file()
    try:
        raw = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    account = raw.get("opencode") if isinstance(raw, dict) else None
    key = account.get("key") if isinstance(account, dict) else None
    if not isinstance(key, str):
        return None
    key = key.strip()
    return key or None


def sandwalk_connected() -> bool:
    cfg = Config.load()
    saved = cfg.get("llm.opencode_api_key")
    return isinstance(saved, str) and bool(saved.strip())


def write_cli_key(key: str, path: Path | None = None) -> None:
    """Store a key where the OpenCode CLI reads it. The key is never logged."""
    secret = key.strip()
    if not secret:
        return
    file = path or auth_file()
    file.parent.mkdir(parents=True, exist_ok=True)
    try:
        raw = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        raw = {}
    if not isinstance(raw, dict):
        raw = {}
    account = raw.get("opencode")
    if not isinstance(account, dict):
        account = {}
    account["type"] = "api"
    account["key"] = secret
    raw["opencode"] = account
    file.write_text(json.dumps(raw), encoding="utf-8")
    file.chmod(0o600)


def sync_cli_key(path: Path | None = None) -> bool:
    """Copy the OpenCode CLI key into Sandwalk when it differs.

    The CLI and the Zen API key are the same secret. A new key created in
    the OpenCode app should replace the one Sandwalk saved. The key is never
    returned.
    """
    key = read_cli_key(path)
    if not key:
        return False
    cfg = Config.load()
    saved = cfg.get("llm.opencode_api_key")
    if isinstance(saved, str) and saved.strip() == key:
        return False
    cfg.set("llm.opencode_api_key", key)
    cfg.save()
    return True


def import_cli_key(path: Path | None = None) -> dict[str, Any]:
    """Copy the CLI key into Sandwalk. The key is never included in the result."""
    key = read_cli_key(path)
    if not key:
        return {"connected": sandwalk_connected(), "imported": False}
    cfg = Config.load()
    cfg.set("llm.opencode_api_key", key)
    cfg.save()
    return {"connected": True, "imported": True}


def status() -> dict[str, Any]:
    return {
        "connected": sandwalk_connected(),
        "available": read_cli_key() is not None,
    }
