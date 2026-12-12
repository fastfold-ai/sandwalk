"""Read the ChatGPT plan from an official Codex login.

``codex login`` opens OpenAI's account picker. The ID token in Codex's
auth file includes ``chatgpt_plan_type``. Sandwalk reads that claim only.
The access and refresh tokens stay in the file.
"""

from __future__ import annotations

import base64
import json
import os
import subprocess
from pathlib import Path

from agent.plan_cli import PlanCliError, ensure_binary, find_binary

AUTH_FILE = Path.home() / ".codex" / "auth.json"


class CodexLoginError(RuntimeError):
    """Codex is missing or its login could not be started."""


def codex_binary() -> str | None:
    return find_binary("codex")


def _jwt_payload(token: str) -> dict | None:
    parts = token.split(".")
    if len(parts) < 2:
        return None
    payload = parts[1] + "=" * (-len(parts[1]) % 4)
    try:
        claims = json.loads(base64.urlsafe_b64decode(payload))
    except (ValueError, json.JSONDecodeError):
        return None
    return claims if isinstance(claims, dict) else None


def identity(auth_file: Path | None = None) -> dict[str, str] | None:
    """Email and plan from a Codex auth file. None when Codex is signed out."""
    path = auth_file or AUTH_FILE
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    tokens = raw.get("tokens") if isinstance(raw, dict) else None
    if not isinstance(tokens, dict):
        return None
    id_token = tokens.get("id_token")
    if not isinstance(id_token, str):
        return None
    claims = _jwt_payload(id_token)
    if not claims:
        return None
    auth = claims.get("https://api.openai.com/auth")
    plan = auth.get("chatgpt_plan_type") if isinstance(auth, dict) else None
    email = claims.get("email")
    if not isinstance(plan, str) or not plan.strip():
        return None
    return {
        "email": email.strip() if isinstance(email, str) else "",
        "plan": plan.strip(),
    }


def start_login(home: Path | None = None) -> subprocess.Popen[str]:
    """Open the official Codex account picker. Returns the running process."""
    try:
        binary = ensure_binary("codex")
    except PlanCliError as exc:
        raise CodexLoginError(str(exc)) from exc
    env = os.environ.copy()
    if home is not None:
        env["CODEX_HOME"] = str(home)
    try:
        return subprocess.Popen(  # noqa: S603 - the official Codex binary, fixed args
            [binary, "login"],
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
            text=True,
        )
    except OSError as exc:
        raise CodexLoginError("Could not open Codex sign-in.") from exc
