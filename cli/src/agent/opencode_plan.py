"""Free OpenCode models, through the official OpenCode CLI.

OpenCode rejects its free models from any other client. ``opencode run`` is
that client. The paid OpenAI-compatible API stays on the API key path.
"""

from __future__ import annotations

import json
import os
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

from agent.plan_cli import (
    LoginCancelled,
    PlanCliError,
    ensure_binary,
    find_binary,
    finish_login,
    login_status,
    prepare_login,
    set_login_phase,
)
from agent.plan_cli import cancel_login as _cancel_plan_login

AUTH_URL = "https://opencode.ai/docs/zen/#privacy"
WORKSPACE = Path.home() / ".sandwalk" / "opencode-plan-workspace"
# Empty data dir so free chats do not send the saved Zen key. That key is a
# different product, and an expired one makes free models fail.
PLAN_DATA = Path.home() / ".sandwalk" / "opencode-plan-data"
ENABLED = Path.home() / ".sandwalk" / "opencode-free.json"


def signed_in_text(text: str) -> bool:
    """True when ``opencode auth list`` shows an OpenCode credential."""
    for line in text.splitlines():
        if "OpenCode" in line and "credential" not in line.lower():
            return True
    return False


def reply_text(raw: str) -> str:
    """Pull assistant text out of ``opencode run --format json``."""
    chunks: list[str] = []
    for line in raw.splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if not isinstance(event, dict):
            continue
        part = event.get("part")
        if isinstance(part, dict) and str(part.get("type") or "") == "text":
            chunks.append(str(part.get("text") or ""))
            continue
        if event.get("type") == "text":
            chunks.append(str(event.get("text") or ""))
    joined = "".join(chunks).strip()
    text = joined or raw.strip()
    lowered = text.lower()
    if "api_key_expired" in lowered or "has expired" in lowered:
        return (
            "This OpenCode API key has expired. Create a new key in the "
            "OpenCode Console and replace it. Signing in again does not renew it."
        )
    return text


def _run(binary: str, *args: str) -> subprocess.CompletedProcess[str] | None:
    try:
        return subprocess.run(
            [binary, *args],
            capture_output=True,
            text=True,
            stdin=subprocess.DEVNULL,
            timeout=20,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None


def _auth_text(binary: str | None) -> str:
    if not binary:
        return ""
    completed = _run(binary, "auth", "list")
    if completed is None:
        return ""
    return f"{completed.stdout or ''}\n{completed.stderr or ''}"


_connected_cache: tuple[float, bool] | None = None


def free_enabled() -> bool:
    try:
        raw = json.loads(ENABLED.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return False
    return isinstance(raw, dict) and raw.get("enabled") is True


def set_free_enabled(enabled: bool) -> None:
    global _connected_cache
    ENABLED.parent.mkdir(parents=True, exist_ok=True)
    ENABLED.write_text(json.dumps({"enabled": enabled}), encoding="utf-8")
    _connected_cache = None


def is_connected() -> bool:
    global _connected_cache
    now = time.time()
    if _connected_cache and now - _connected_cache[0] < 30:
        return _connected_cache[1]
    connected = free_enabled() and find_binary("opencode") is not None
    _connected_cache = (now, connected)
    return connected


def _show_free_models() -> None:
    """Unhide the free catalog once OpenCode Free is on.

    Connecting does not clear hides by itself, so the picker kept the raw id
    and search never listed these models.
    """
    from agent.config import Config
    from agent_server.models_service.mutate import enable_models_for_provider

    cfg = Config.load()
    if enable_models_for_provider(cfg, "opencode-plan"):
        cfg.save()


def list_accounts() -> dict[str, Any]:
    global _connected_cache
    binary = find_binary("opencode")
    connected = free_enabled() and binary is not None
    _connected_cache = (time.time(), connected)
    if connected:
        finish_login("opencode")
        _show_free_models()
    accounts = (
        [{"id": "default", "connected": True, "email": None, "plan": "free"}]
        if connected
        else []
    )
    progress = login_status("opencode")
    if connected:
        progress = {"phase": "idle", "detail": None, "code": None, "url": None}
    return {"installed": bool(binary), "accounts": accounts, "login": progress}


def _watch() -> None:
    try:
        binary = ensure_binary("opencode")
        if signed_in_text(_auth_text(binary)):
            finish_login("opencode")
            return
        set_login_phase(
            "opencode",
            "waiting",
            "Create a key in the browser. OpenCode keeps it for free models.",
            url=AUTH_URL,
        )
        deadline = time.time() + 10 * 60
        while time.time() < deadline:
            if signed_in_text(_auth_text(binary)):
                finish_login("opencode")
                return
            time.sleep(2)
        set_login_phase("opencode", "error", "OpenCode sign-in timed out.")
    except LoginCancelled:
        return
    except PlanCliError as exc:
        set_login_phase("opencode", "error", str(exc))


def start_login(*, force: bool = False) -> dict[str, Any]:
    _ = force
    try:
        ensure_binary("opencode")
    except (LoginCancelled, PlanCliError) as exc:
        set_login_phase("opencode", "error", str(exc))
        return {"accountId": "default", "started": False, "phase": "error", "url": None}
    set_free_enabled(True)
    _show_free_models()
    finish_login("opencode")
    return {"accountId": "default", "started": True, "phase": "idle", "url": None}


def cancel_login() -> dict[str, Any]:
    _cancel_plan_login("opencode")
    return list_accounts()


def logout() -> dict[str, Any]:
    set_free_enabled(False)
    finish_login("opencode")
    return list_accounts()


def run_prompt(binary: str, model: str, prompt: str) -> str:
    """One ``opencode run`` in an empty folder. The plan agent is not used."""
    WORKSPACE.mkdir(parents=True, exist_ok=True)
    model_id = model if "/" in model else f"opencode/{model}"
    PLAN_DATA.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    # Keyless, like Turnstone's free models. The Zen key must not be sent.
    env["XDG_DATA_HOME"] = str(PLAN_DATA)
    env.pop("OPENCODE_API_KEY", None)
    try:
        completed = subprocess.run(
            [
                binary,
                "run",
                "--format",
                "json",
                "--dir",
                str(WORKSPACE),
                "--model",
                model_id,
                prompt,
            ],
            capture_output=True,
            text=True,
            env=env,
            cwd=str(WORKSPACE),
            timeout=600,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return f"OpenCode request failed ({exc.__class__.__name__})."
    text = reply_text(completed.stdout or "")
    if completed.returncode != 0 and not text:
        err = (completed.stderr or "").strip()
        return err or "OpenCode did not reply."
    return text or "OpenCode did not reply."
