"""Find or install the official CLI a plan sign-in needs.

Cursor, Claude, and Codex each publish a one-line installer. Sandwalk runs
that installer only when the command is missing, then uses the binary for the
provider's own login.
"""

from __future__ import annotations

import os
import shutil
import signal
import subprocess
import threading
import time
from dataclasses import dataclass
from pathlib import Path

# Official installers. The shell is fixed; nothing from the user is interpolated.
_INSTALLERS: dict[str, tuple[str, str]] = {
    "claude": ("https://claude.ai/install.sh", "bash"),
    "codex": ("https://chatgpt.com/codex/install.sh", "sh"),
    "cursor": ("https://cursor.com/install", "bash"),
    # The stock Grok CLI. It signs in at accounts.x.ai. The "unified" build
    # signs in to a Cursor account instead, so it is not used here.
    "grok": ("https://x.ai/cli/install.sh", "bash"),
    # Antigravity CLI. Personal Google sign-in (Free, Pro, Ultra) lives here.
    "google": ("https://antigravity.google/cli/install.sh", "bash"),
    "opencode": ("https://opencode.ai/install", "bash"),
}

_BINARY_NAMES: dict[str, tuple[str, ...]] = {
    "claude": ("claude",),
    "codex": ("codex",),
    # ``cursor-agent`` first: a Grok install on PATH also takes the name ``agent``.
    "cursor": ("cursor-agent", "agent"),
    "opencode": ("opencode",),
}


def grok_install_home() -> Path:
    """Private folder for the Grok CLI.

    xAI's installer links ``~/.local/bin/agent``, which is also the Cursor CLI's
    command. Installing under this folder leaves every command on PATH alone.
    """
    return Path.home() / ".sandwalk" / "grok-cli"


class PlanCliError(RuntimeError):
    """The CLI could not be found or installed."""


class LoginCancelled(PlanCliError):
    """The user cancelled an install or browser sign-in."""


_LABELS = {
    "claude": "Claude Code",
    "codex": "Codex",
    "cursor": "the Cursor CLI",
    "grok": "the Grok CLI",
    "google": "the Google CLI",
    "opencode": "the OpenCode CLI",
}


@dataclass
class _Run:
    phase: str = "idle"
    detail: str | None = None
    # Device-code sign-in: the code to confirm and the page that asks for it.
    code: str | None = None
    url: str | None = None
    proc: subprocess.Popen[str] | None = None
    cancelled: bool = False


_runs: dict[str, _Run] = {}
_lock = threading.Lock()


def _detail(kind: str, phase: str) -> str | None:
    label = _LABELS.get(kind, kind)
    if phase == "installing":
        return f"Installing {label}…"
    if phase == "waiting":
        return "Waiting for the browser sign-in."
    return None


def prepare_login(kind: str) -> str:
    """Mark a sign-in as installing or waiting. A second click does not restart it."""
    with _lock:
        current = _runs.get(kind)
        if current and current.phase in {"installing", "waiting"} and not current.cancelled:
            return current.phase
        phase = "waiting" if find_binary(kind) else "installing"
        _runs[kind] = _Run(phase=phase, detail=_detail(kind, phase))
        return phase


def login_status(kind: str) -> dict[str, str | None]:
    with _lock:
        run = _runs.get(kind)
        if run is None or run.cancelled:
            return {"phase": "idle", "detail": None, "code": None, "url": None}
        return {"phase": run.phase, "detail": run.detail, "code": run.code, "url": run.url}


def set_login_phase(
    kind: str,
    phase: str,
    detail: str | None = None,
    *,
    code: str | None = None,
    url: str | None = None,
) -> None:
    with _lock:
        run = _runs.setdefault(kind, _Run())
        if run.cancelled and phase != "idle":
            raise LoginCancelled("Sign-in cancelled.")
        run.phase = phase
        run.detail = detail if detail is not None else _detail(kind, phase)
        run.code = code
        run.url = url


def attach_login_process(kind: str, proc: subprocess.Popen[str]) -> None:
    with _lock:
        run = _runs.setdefault(kind, _Run())
        if run.cancelled:
            _kill(proc)
            raise LoginCancelled("Sign-in cancelled.")
        run.proc = proc


def finish_login(kind: str) -> None:
    """The account is connected. Leave the process alone and clear the prompt."""
    with _lock:
        run = _runs.get(kind)
        if run is None:
            return
        run.phase = "idle"
        run.detail = None
        run.code = None
        run.url = None
        run.proc = None
        run.cancelled = False


def cancel_login(kind: str) -> None:
    """Stop an installer or browser sign-in for this provider."""
    with _lock:
        run = _runs.get(kind)
        proc = run.proc if run else None
        if run:
            run.cancelled = True
            run.phase = "idle"
            run.detail = None
            run.code = None
            run.url = None
            run.proc = None
    _kill(proc)


def _cancelled(kind: str) -> bool:
    with _lock:
        run = _runs.get(kind)
        return bool(run and run.cancelled)


def _kill(proc: subprocess.Popen[str] | None) -> None:
    if proc is None or proc.poll() is not None:
        return
    try:
        os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
    except (OSError, ProcessLookupError):
        proc.terminate()


def _home_bin() -> Path:
    return Path.home() / ".local" / "bin"


def _candidate(name: str) -> str | None:
    found = shutil.which(name)
    if found:
        return found
    path = _home_bin() / name
    if path.is_file() and os.access(path, os.X_OK):
        return str(path)
    return None


def google_binary() -> Path:
    return Path.home() / ".sandwalk" / "agy-cli" / "agy"


def opencode_binary() -> Path:
    return Path.home() / ".opencode" / "bin" / "opencode"


def find_binary(kind: str) -> str | None:
    if kind == "opencode":
        path = opencode_binary()
        if path.is_file() and os.access(path, os.X_OK):
            return str(path)
        return _candidate("opencode")
    if kind == "google":
        path = google_binary()
        if path.is_file() and os.access(path, os.X_OK):
            return str(path)
        return _candidate("agy")
    if kind == "grok":
        # Only Sandwalk's own copy. A ``grok`` on PATH may be the unified build.
        path = grok_install_home() / ".grok" / "bin" / "grok"
        return str(path) if path.exists() and os.access(path, os.X_OK) else None
    for name in _BINARY_NAMES[kind]:
        found = _candidate(name)
        if found:
            return found
    return None


def _env_with_local_bin() -> dict[str, str]:
    env = os.environ.copy()
    local_bin = str(_home_bin())
    current = env.get("PATH") or ""
    if local_bin not in current.split(":"):
        env["PATH"] = f"{local_bin}:{current}" if current else local_bin
    return env


def _wait_proc(kind: str, proc: subprocess.Popen[str], timeout: float) -> int:
    deadline = time.time() + timeout
    while proc.poll() is None:
        if _cancelled(kind):
            _kill(proc)
            raise LoginCancelled("Sign-in cancelled.")
        if time.time() > deadline:
            _kill(proc)
            raise PlanCliError(f"Could not install {kind}.")
        time.sleep(0.2)
    if _cancelled(kind):
        raise LoginCancelled("Sign-in cancelled.")
    return proc.returncode or 0


def ensure_binary(kind: str) -> str:
    """Return the CLI path, installing the official package when it is missing."""
    found = find_binary(kind)
    if found:
        return found
    if _cancelled(kind):
        raise LoginCancelled("Sign-in cancelled.")
    set_login_phase(kind, "installing")
    url, shell = _INSTALLERS[kind]
    if shell not in {"bash", "sh"}:
        raise PlanCliError(f"Cannot install {kind}.")
    # The URL and shell come from the fixed installer table, not from the user.
    if kind == "google":
        # --dir keeps the copy Sandwalk runs. The installer also links agy on PATH.
        command = f"curl -fsSL {url} | {shell} -s -- --dir {google_binary().parent}"
    else:
        command = f"curl -fsSL {url} | {shell}"
    env = _env_with_local_bin()
    if kind == "grok":
        home = grok_install_home()
        home.mkdir(parents=True, exist_ok=True)
        env["HOME"] = str(home)
        for name in ("XDG_CONFIG_HOME", "CURSOR_CONFIG_DIR", "GROK_HOME"):
            env.pop(name, None)
    try:
        proc = subprocess.Popen(  # noqa: S603 - official installer, fixed command
            ["bash", "-c" if kind == "grok" else "-lc", command],
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
    except OSError as exc:
        raise PlanCliError(f"Could not install {kind}.") from exc
    attach_login_process(kind, proc)
    code = _wait_proc(kind, proc, 300)
    if code != 0:
        raise PlanCliError(f"Could not install {kind}.")
    found = find_binary(kind)
    if not found:
        raise PlanCliError(f"{kind} installed, but the command is not on PATH.")
    return found
