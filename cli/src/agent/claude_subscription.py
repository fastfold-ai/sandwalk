"""Bring a Claude plan into Sandwalk through the official Claude Code sign-in.

Anthropic does not allow another app to offer its own Claude login. The
``claude`` binary opens Anthropic's browser page and keeps the token. Sandwalk
only reads the public status (email, plan) and never the credential file.
Each extra account gets its own ``CLAUDE_CONFIG_DIR``.
"""

from __future__ import annotations

import json
import os
import subprocess
import threading
import uuid
from pathlib import Path
from typing import Any

from agent.config.constants import CONFIG_DIR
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

_STATUS_KEYS = (
    "loggedIn",
    "authMethod",
    "email",
    "subscriptionType",
    "planTier",
    "orgName",
)
# The API copies the Anthropic key into the environment. Claude then reports
# an API-key login and omits the subscription email and plan.
_IGNORED_ENV = ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN")


def _subscription_env() -> dict[str, str]:
    env = os.environ.copy()
    for key in _IGNORED_ENV:
        env.pop(key, None)
    return env
_INDEX = CONFIG_DIR / "claude-accounts.json"


class ClaudeSubscriptionError(RuntimeError):
    """The Claude Code CLI is missing or rejected the command."""


def claude_binary() -> str | None:
    return find_binary("claude")


def _run_status(config_dir: Path | None) -> dict[str, Any]:
    binary = claude_binary()
    if not binary:
        return {}
    env = _subscription_env()
    if config_dir is not None:
        env["CLAUDE_CONFIG_DIR"] = str(config_dir)
    try:
        completed = subprocess.run(
            [binary, "auth", "status", "--json"],
            capture_output=True,
            text=True,
            env=env,
            timeout=20,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return {}
    raw = (completed.stdout or "").strip()
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return {}
    if not isinstance(parsed, dict):
        return {}
    return {key: parsed.get(key) for key in _STATUS_KEYS}


def public_account(account_id: str, status: dict[str, Any]) -> dict[str, Any]:
    method = status.get("authMethod") if isinstance(status.get("authMethod"), str) else ""
    # An API key in the environment is not the Claude subscription.
    logged_in = bool(status.get("loggedIn")) and method != "api_key"
    plan = status.get("planTier") or status.get("subscriptionType")
    return {
        "id": account_id,
        "connected": logged_in,
        "email": status.get("email") if isinstance(status.get("email"), str) else None,
        "plan": plan if isinstance(plan, str) else None,
        "authMethod": status.get("authMethod") if isinstance(status.get("authMethod"), str) else None,
    }


def _load_extra() -> list[dict[str, str]]:
    try:
        parsed = json.loads(_INDEX.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    if not isinstance(parsed, list):
        return []
    rows: list[dict[str, str]] = []
    for item in parsed:
        if not isinstance(item, dict):
            continue
        account_id = str(item.get("id") or "").strip()
        config_dir = str(item.get("configDir") or "").strip()
        if account_id and config_dir:
            rows.append({"id": account_id, "configDir": config_dir})
    return rows


def _save_extra(rows: list[dict[str, str]]) -> None:
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    _INDEX.write_text(json.dumps(rows, indent=2) + "\n", encoding="utf-8")


def _config_dir_for(account_id: str) -> Path | None:
    if account_id == "default":
        return None
    for row in _load_extra():
        if row["id"] == account_id:
            return Path(row["configDir"]).expanduser()
    return None


def list_accounts() -> dict[str, Any]:
    installed = claude_binary() is not None
    accounts = [public_account("default", _run_status(None) if installed else {})]
    if installed:
        for row in _load_extra():
            accounts.append(public_account(row["id"], _run_status(Path(row["configDir"]))))
    if any(account.get("connected") for account in accounts):
        finish_login("claude")
    return {"installed": installed, "accounts": accounts, "login": login_status("claude")}


def start_login(account_id: str | None = None) -> dict[str, Any]:
    """Open Anthropic's Claude Code sign-in. Installs the CLI first when needed."""
    target = (account_id or "default").strip() or "default"
    config_dir: Path | None
    if target == "new":
        target = uuid.uuid4().hex[:12]
        config_dir = CONFIG_DIR / "claude-accounts" / target
        config_dir.mkdir(parents=True, exist_ok=True)
        extra = _load_extra()
        extra.append({"id": target, "configDir": str(config_dir)})
        _save_extra(extra)
    else:
        config_dir = _config_dir_for(target)
        if target != "default" and config_dir is None:
            raise ClaudeSubscriptionError("That Claude account is not on this Mac.")
    env = _subscription_env()
    if config_dir is not None:
        env["CLAUDE_CONFIG_DIR"] = str(config_dir)
    phase = prepare_login("claude")

    def work() -> None:
        try:
            binary = ensure_binary("claude")
            proc = subprocess.Popen(  # noqa: S603 - the official Claude Code binary, fixed args
                [binary, "auth", "login", "--claudeai"],
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            attach_login_process("claude", proc)
            set_login_phase("claude", "waiting")
        except LoginCancelled:
            return
        except (OSError, PlanCliError) as exc:
            try:
                set_login_phase("claude", "error", str(exc) or "Could not open Claude sign-in.")
            except LoginCancelled:
                return

    threading.Thread(target=work, name="claude-plan-login", daemon=True).start()
    return {"accountId": target, "started": True, "phase": phase}


def cancel_login() -> dict[str, Any]:
    from agent.plan_cli import cancel_login as cancel

    cancel("claude")
    return list_accounts()


def logout(account_id: str) -> dict[str, Any]:
    binary = claude_binary()
    target = account_id.strip() or "default"
    config_dir = _config_dir_for(target)
    if target != "default" and config_dir is None:
        raise ClaudeSubscriptionError("That Claude account is not on this Mac.")
    if binary:
        env = _subscription_env()
        if config_dir is not None:
            env["CLAUDE_CONFIG_DIR"] = str(config_dir)
        subprocess.run(
            [binary, "auth", "logout"],
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=20,
            check=False,
        )
    if target != "default":
        _save_extra([row for row in _load_extra() if row["id"] != target])
    return list_accounts()
