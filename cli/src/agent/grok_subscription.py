"""Sign in to a Grok plan through xAI's official Grok CLI (``grok login``).

The CLI prints a link to accounts.x.ai and a short code. Sandwalk shows that
code and opens the link. The CLI keeps the token in its own folder
(``GROK_HOME``); Sandwalk reads only the email and plan name from it.
"""

from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import threading
import time
from pathlib import Path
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
from agent.plan_cli import cancel_login as _cancel_plan_login

_EMAIL = re.compile(r"^[\w.+-]+@[\w.-]+\.\w+$")
_URL = re.compile(r"https://\S+")
_CODE = re.compile(r"\b[A-Z0-9]{4}-[A-Z0-9]{4}\b")
_ANSI = re.compile(r"\x1b\[[0-9;]*m")
_PLAN_KEYS = ("plan", "plan_type", "tier", "subscription_tier", "subscription", "subscription_type")


class GrokSubscriptionError(RuntimeError):
    """The Grok CLI is missing or rejected the command."""


def grok_home() -> Path:
    """Sandwalk's own Grok login folder, separate from a ``~/.grok`` the user may have."""
    return Path.home() / ".sandwalk" / "grok-accounts" / "default"


def _env() -> dict[str, str]:
    env = os.environ.copy()
    # With an API key set, the CLI would bill that key instead of the plan.
    env.pop("XAI_API_KEY", None)
    env["GROK_HOME"] = str(grok_home())
    # Sandwalk shows the code and opens the page itself.
    env["NO_OPEN_BROWSER"] = "1"
    return env


def _run(binary: str, *args: str) -> str:
    try:
        completed = subprocess.run(
            [binary, *args],
            capture_output=True,
            text=True,
            env=_env(),
            stdin=subprocess.DEVNULL,
            timeout=20,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return f"{completed.stdout or ''}\n{completed.stderr or ''}"


def _jwt_claims(token: str) -> dict[str, Any] | None:
    parts = token.split(".")
    if len(parts) != 3:
        return None
    payload = parts[1] + "=" * (-len(parts[1]) % 4)
    try:
        claims = json.loads(base64.urlsafe_b64decode(payload))
    except (ValueError, json.JSONDecodeError):
        return None
    return claims if isinstance(claims, dict) else None


def identity_from_auth(raw: object) -> dict[str, str | None]:
    """Email and plan name from the CLI's auth file. Tokens are never returned."""
    found: dict[str, str | None] = {"email": None, "plan": None}

    def visit(node: object, depth: int) -> None:
        if depth > 6:
            return
        if isinstance(node, dict):
            for key, value in node.items():
                name = str(key).lower()
                if isinstance(value, str):
                    text = value.strip()
                    if name == "email" and not found["email"] and _EMAIL.match(text):
                        found["email"] = text
                    elif name in _PLAN_KEYS and not found["plan"] and 0 < len(text) <= 32:
                        found["plan"] = text.lower().replace(" ", "_")
                    elif text.count(".") == 2 and len(text) > 40:
                        claims = _jwt_claims(text)
                        if claims:
                            visit(claims, depth + 1)
                else:
                    visit(value, depth + 1)
        elif isinstance(node, list):
            for item in node:
                visit(item, depth + 1)

    visit(raw, 0)
    return found


def _read_identity() -> dict[str, str | None] | None:
    """None when the CLI has no saved login."""
    try:
        raw = json.loads((grok_home() / "auth.json").read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return identity_from_auth(raw)


def parse_models(text: str) -> list[str]:
    """Model ids from ``grok models``: lines such as ``  * grok-4.6 (default)``."""
    ids: list[str] = []
    for line in text.splitlines():
        stripped = line.strip()
        if stripped[:2] in {"* ", "- "}:
            model = stripped[2:].split()[0] if stripped[2:].split() else ""
            if model:
                ids.append(model)
    return ids


_connected_cache: tuple[float, bool] | None = None
_models_cache: tuple[float, frozenset[str]] | None = None


def list_accounts() -> dict[str, Any]:
    global _connected_cache
    binary = find_binary("grok")
    ident = _read_identity() if binary else None
    connected = False
    if binary and ident is not None:
        # A saved login can be expired. The CLI says so when asked for models.
        connected = "not authenticated" not in _run(binary, "models").lower()
    _connected_cache = (time.time(), connected)
    if connected:
        finish_login("grok")
    accounts = (
        [{"id": "default", "connected": True, "email": ident["email"], "plan": ident["plan"]}]
        if connected and ident is not None
        else []
    )
    return {"installed": binary is not None, "accounts": accounts, "login": login_status("grok")}


def is_connected() -> bool:
    """Whether a Grok account is signed in. Reuses a recent check for 30 seconds."""
    cached = _connected_cache
    if cached and time.time() - cached[0] < 30:
        return cached[1]
    return bool(list_accounts().get("accounts"))


def available_model_ids() -> frozenset[str]:
    """Model ids this account can run, from ``grok models``. Cached for 10 minutes."""
    global _models_cache
    now = time.time()
    if _models_cache and now - _models_cache[0] < 600 and _models_cache[1]:
        return _models_cache[1]
    binary = find_binary("grok")
    found = frozenset(parse_models(_run(binary, "models"))) if binary else frozenset()
    _models_cache = (now, found)
    return found


def start_login() -> dict[str, Any]:
    """Install the CLI when needed, then start xAI's device-code sign-in."""
    phase = prepare_login("grok")

    def work() -> None:
        try:
            binary = ensure_binary("grok")
            grok_home().mkdir(parents=True, exist_ok=True)
            proc = subprocess.Popen(  # noqa: S603 - official Grok CLI, fixed args
                [binary, "login", "--device-auth"],
                env=_env(),
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                start_new_session=True,
                text=True,
            )
            attach_login_process("grok", proc)
            set_login_phase("grok", "waiting")
            url: str | None = None
            code: str | None = None
            for line in proc.stdout or []:
                clean = _ANSI.sub("", line)
                url = url or (match.group(0) if (match := _URL.search(clean)) else None)
                code = code or (match.group(0) if (match := _CODE.search(clean)) else None)
                if url and code:
                    set_login_phase(
                        "grok",
                        "waiting",
                        "Confirm this code on the xAI sign-in page.",
                        code=code,
                        url=url,
                    )
            if proc.wait() != 0:
                set_login_phase("grok", "error", "Grok sign-in did not finish. Try again.")
        except LoginCancelled:
            return
        except (OSError, PlanCliError) as exc:
            try:
                set_login_phase("grok", "error", str(exc) or "Could not open Grok sign-in.")
            except LoginCancelled:
                return

    threading.Thread(target=work, name="grok-plan-login", daemon=True).start()
    return {"accountId": "default", "started": True, "phase": phase}


def cancel_login() -> dict[str, Any]:
    _cancel_plan_login("grok")
    return list_accounts()


def logout() -> dict[str, Any]:
    binary = find_binary("grok")
    if binary:
        _run(binary, "logout")
    return list_accounts()
