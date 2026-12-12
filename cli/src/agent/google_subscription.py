"""Sign in to a Google plan through the official Antigravity CLI (``agy login``).

Personal Google accounts (Free, Pro, Ultra) complete Google's own browser
sign-in. The CLI keeps the token. Sandwalk reads only whether the login
succeeded, plus an email when the status line includes one.
"""

from __future__ import annotations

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

_EMAIL = re.compile(r"[\w.+-]+@[\w.-]+\.\w+")
_MODEL = re.compile(r"\bgemini-[a-z0-9][a-z0-9._-]*\b")
_LOCATIONS = {"global": "global", "us": "us", "eu": "eu"}
SETTINGS_FILE = Path.home() / ".gemini" / "antigravity-cli" / "settings.json"


class GoogleSubscriptionError(RuntimeError):
    """The Google CLI is missing or rejected the command."""


def _env() -> dict[str, str]:
    env = os.environ.copy()
    # A developer key would bill the API instead of the Google plan.
    for name in ("GEMINI_API_KEY", "GOOGLE_API_KEY"):
        env.pop(name, None)
    return env


def _run(binary: str, *args: str) -> subprocess.CompletedProcess[str] | None:
    try:
        return subprocess.run(
            [binary, *args],
            capture_output=True,
            text=True,
            env=_env(),
            stdin=subprocess.DEVNULL,
            timeout=20,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None


def _text(completed: subprocess.CompletedProcess[str] | None) -> str:
    if completed is None:
        return ""
    return f"{completed.stdout or ''}\n{completed.stderr or ''}"


def email_from_status(text: str) -> str | None:
    match = _EMAIL.search(text)
    return match.group(0) if match else None


def parse_models(text: str) -> list[str]:
    if "sign in" in text.lower() or "not signed in" in text.lower():
        return []
    found: list[str] = []
    for match in _MODEL.finditer(text.lower()):
        model = match.group(0)
        if model not in found:
            found.append(model)
    return found


_connected_cache: tuple[float, bool] | None = None
_models_cache: tuple[float, frozenset[str]] | None = None


def _show_plan_models() -> None:
    """Unhide Google plan models once the CLI is signed in."""
    from agent.config import Config
    from agent_server.models_service.mutate import enable_models_for_provider

    cfg = Config.load()
    if enable_models_for_provider(cfg, "google-plan"):
        cfg.save()


def list_accounts() -> dict[str, Any]:
    global _connected_cache
    binary = find_binary("google")
    completed = _run(binary, "login", "--status") if binary else None
    connected = completed is not None and completed.returncode == 0
    _connected_cache = (time.time(), connected)
    if connected:
        finish_login("google")
        _show_plan_models()
    text = _text(completed)
    accounts = (
        [{"id": "default", "connected": True, "email": email_from_status(text), "plan": None}]
        if connected
        else []
    )
    return {"installed": binary is not None, "accounts": accounts, "login": login_status("google")}


def is_connected() -> bool:
    cached = _connected_cache
    if cached and time.time() - cached[0] < 30:
        return cached[1]
    return bool(list_accounts().get("accounts"))


def available_model_ids() -> frozenset[str]:
    global _models_cache
    now = time.time()
    if _models_cache and now - _models_cache[0] < 600 and _models_cache[1]:
        return _models_cache[1]
    binary = find_binary("google")
    found = frozenset(parse_models(_text(_run(binary, "models")))) if binary else frozenset()
    _models_cache = (now, found)
    return found


def write_login_settings(
    *,
    enterprise: bool,
    project: str | None = None,
    location: str | None = None,
    settings_file: Path | None = None,
) -> None:
    """Record personal vs Gemini Enterprise before ``agy login`` reads settings.json."""
    path = settings_file or SETTINGS_FILE
    try:
        current = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    except (OSError, json.JSONDecodeError):
        current = {}
    if not isinstance(current, dict):
        current = {}
    current["enableBusinessLogin"] = enterprise
    if enterprise:
        project_id = (project or "").strip()
        if not project_id:
            raise GoogleSubscriptionError("Enter a Google Cloud project ID.")
        place = _LOCATIONS.get((location or "global").strip().lower())
        if place is None:
            raise GoogleSubscriptionError("Location must be Global, United States, or European Union.")
        gcp = current.get("gcp") if isinstance(current.get("gcp"), dict) else {}
        gcp["project"] = project_id
        gcp["location"] = place
        current["gcp"] = gcp
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(current, indent=2) + "\n", encoding="utf-8")


def start_login(
    *,
    enterprise: bool = False,
    project: str | None = None,
    location: str | None = None,
) -> dict[str, Any]:
    """Install the CLI when needed, then open Google's browser sign-in."""
    write_login_settings(enterprise=enterprise, project=project, location=location)
    phase = prepare_login("google")

    def work() -> None:
        try:
            binary = ensure_binary("google")
            env = _env()
            if enterprise and project:
                env["GOOGLE_CLOUD_PROJECT"] = project.strip()
                env["GOOGLE_CLOUD_LOCATION"] = _LOCATIONS[(location or "global").strip().lower()]
            proc = subprocess.Popen(  # noqa: S603 - official Antigravity CLI, fixed args
                [binary, "login"],
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            attach_login_process("google", proc)
            set_login_phase("google", "waiting", "Waiting for the browser sign-in.")
            code = proc.wait()
            if code != 0:
                set_login_phase("google", "error", "Google sign-in did not finish. Try again.")
        except LoginCancelled:
            return
        except (OSError, PlanCliError) as exc:
            try:
                set_login_phase("google", "error", str(exc) or "Could not open Google sign-in.")
            except LoginCancelled:
                return

    threading.Thread(target=work, name="google-plan-login", daemon=True).start()
    return {"accountId": "default", "started": True, "phase": phase}


def cancel_login() -> dict[str, Any]:
    _cancel_plan_login("google")
    return list_accounts()


def logout() -> dict[str, Any]:
    binary = find_binary("google")
    if binary:
        _run(binary, "logout")
    return list_accounts()


WORKSPACE = Path.home() / ".sandwalk" / "google-plan-workspace"
