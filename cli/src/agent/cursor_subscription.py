"""Sign in to a Cursor plan through the official Cursor CLI (``agent login``)."""

from __future__ import annotations

import json
import os
import re
import subprocess
import threading
import time
from typing import Any

from agent.plan_cli import (
    LoginCancelled,
    PlanCliError,
    attach_login_process,
    ensure_binary,
    find_binary,
    finish_login,
    login_status,
    prepare_login,
    set_login_phase,
)

_EMAIL = re.compile(r"[\w.+-]+@[\w.-]+\.\w+")
_TIER = re.compile(r"^Subscription Tier\s+(\S.*?)\s*$", re.MULTILINE)


class CursorSubscriptionError(RuntimeError):
    """The Cursor CLI is missing or rejected the command."""


def _env() -> dict[str, str]:
    env = os.environ.copy()
    local_bin = str(os.path.expanduser("~/.local/bin"))
    current = env.get("PATH") or ""
    if local_bin not in current.split(":"):
        env["PATH"] = f"{local_bin}:{current}" if current else local_bin
    return env


def _binary() -> str | None:
    return find_binary("cursor")


def _run(binary: str, *args: str) -> str:
    try:
        completed = subprocess.run(
            [binary, *args],
            capture_output=True,
            text=True,
            env=_env(),
            timeout=20,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return f"{completed.stdout or ''}\n{completed.stderr or ''}"


def tier_from_about(text: str) -> str | None:
    """Plan name from ``agent about``, such as ``ultra``."""
    match = _TIER.search(text)
    if not match:
        return None
    raw = match.group(1).strip().lower().replace(" ", "_")
    if raw in {"", "unknown", "none", "n/a", "-"}:
        return None
    return raw


def list_accounts() -> dict[str, Any]:
    binary = _binary()
    email: str | None = None
    logged_in = False
    plan: str | None = None
    if binary:
        status_text = _run(binary, "status", "--format", "json")
        try:
            payload = json.loads(status_text)
        except json.JSONDecodeError:
            payload = {}
        if isinstance(payload, dict):
            logged_in = bool(payload.get("isAuthenticated"))
            info = payload.get("userInfo")
            if isinstance(info, dict) and isinstance(info.get("email"), str):
                email = info["email"]
        if not logged_in:
            lowered = status_text.lower()
            logged_in = "logged in" in lowered or "signed in" in lowered
            if "not logged" in lowered or "not signed" in lowered:
                logged_in = False
            if email is None:
                found = _EMAIL.search(status_text)
                email = found.group(0) if found else None
        if logged_in:
            plan = tier_from_about(_run(binary, "about"))
            finish_login("cursor")
    global _connected_cache
    _connected_cache = (time.time(), bool(logged_in))
    account = {
        "id": "default",
        "connected": bool(logged_in),
        "email": email,
        "plan": plan,
    }
    return {
        "installed": binary is not None,
        "accounts": [account] if logged_in else [],
        "login": login_status("cursor"),
    }


def start_login() -> dict[str, Any]:
    """Install the CLI when needed, then open Cursor's browser sign-in."""
    phase = prepare_login("cursor")

    def work() -> None:
        try:
            binary = ensure_binary("cursor")
            proc = subprocess.Popen(  # noqa: S603 - official Cursor CLI, fixed args
                [binary, "login"],
                env=_env(),
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            attach_login_process("cursor", proc)
            set_login_phase("cursor", "waiting")
        except LoginCancelled:
            return
        except (OSError, PlanCliError) as exc:
            try:
                set_login_phase("cursor", "error", str(exc) or "Could not open Cursor sign-in.")
            except LoginCancelled:
                return

    threading.Thread(target=work, name="cursor-plan-login", daemon=True).start()
    return {"accountId": "default", "started": True, "phase": phase}


_connected_cache: tuple[float, bool] | None = None


def is_connected() -> bool:
    """Whether a Cursor account is signed in. Reuses a recent check for 30 seconds."""
    cached = _connected_cache
    if cached and time.time() - cached[0] < 30:
        return cached[1]
    return any(account.get("connected") for account in list_accounts().get("accounts") or [])


_models_cache: tuple[float, frozenset[str]] | None = None


def available_model_ids() -> frozenset[str]:
    """Model ids this account can run, from ``agent --list-models``. Cached for 10 minutes."""
    global _models_cache
    now = time.time()
    if _models_cache and now - _models_cache[0] < 600 and _models_cache[1]:
        return _models_cache[1]
    binary = _binary()
    ids: set[str] = set()
    if binary:
        for line in _run(binary, "--list-models").splitlines():
            head, sep, _label = line.partition(" - ")
            if sep and head.strip():
                ids.add(head.strip())
    found = frozenset(ids)
    _models_cache = (now, found)
    return found


def resolve_model_id(base: str, effort: str, fast: bool, available: frozenset[str] | None = None) -> str:
    """Turn a catalog row plus Effort and Fast into the id Cursor expects.

    Cursor puts both in the model id, such as ``grok-4.7-medium-fast``. The
    closest id this account lists is used when the exact one does not exist.
    """
    ids = available_model_ids() if available is None else available
    if not ids:
        return base
    speeds = ["-fast", ""] if fast else [""]
    candidates: list[str] = []
    # The chosen effort first, then Cursor's plain id (its default effort).
    for speed in speeds:
        if effort:
            candidates.append(f"{base}-{effort}{speed}")
        candidates.append(f"{base}{speed}")
    # Some models list only a few efforts. Use the nearest one that exists.
    for speed in speeds:
        for level in ("medium", "high", "low"):
            candidates.append(f"{base}-{level}{speed}")
    for candidate in candidates:
        if candidate in ids:
            return candidate
    return base


def cancel_login() -> dict[str, Any]:
    from agent.plan_cli import cancel_login as cancel

    cancel("cursor")
    return list_accounts()


def logout() -> dict[str, Any]:
    binary = _binary()
    if binary:
        subprocess.run(
            [binary, "logout"],
            env=_env(),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=20,
            check=False,
        )
    return list_accounts()
