"""Which Sandwalk surface this process is: the CLI, the Mac app, or the Ubuntu app."""

from __future__ import annotations

import getpass
import os
import platform
import sys

_LABELS = {
    "cli": "CLI",
    "mac": "Mac",
    "ubuntu": "Ubuntu",
    "windows": "Windows",
}


def sandwalk_client_label() -> str:
    """CLI, Mac, Ubuntu, or Windows.

    The desktop launchers set ``SANDWALK_CLIENT``. A supervised serve process
    without that variable is the Mac app on Darwin and the Ubuntu app on Linux.
    A terminal ``sandwalk`` process is the CLI on every OS.
    """
    explicit = str(os.environ.get("SANDWALK_CLIENT") or "").strip().lower()
    if explicit in _LABELS:
        return _LABELS[explicit]
    if str(os.environ.get("SANDWALK_SUPERVISED") or "").strip():
        if sys.platform == "darwin":
            return "Mac"
        if sys.platform.startswith("linux"):
            return "Ubuntu"
    return "CLI"


def sandwalk_machine_label() -> str:
    """``user@host (macOS)`` for this computer. Shown on the Fastfold MCP page."""
    try:
        user = getpass.getuser()
    except Exception:  # noqa: BLE001
        user = ""
    host = platform.node() or "computer"
    system = {"Darwin": "macOS"}.get(platform.system(), platform.system() or "")
    name = f"{user}@{host}" if user else host
    return f"{name} ({system})" if system else name


def sandwalk_user_agent() -> str:
    """User-Agent for outbound HTTP from this process."""
    try:
        from _version import __version__
    except Exception:  # noqa: BLE001
        __version__ = "0.1"
    version = str(__version__ or "0.1").strip() or "0.1"
    machine = sandwalk_machine_label().replace(";", " ")
    return f"Sandwalk/{version} ({sandwalk_client_label()}; {machine}; +https://sandwalk.sh)"


def sandwalk_http_headers(existing: dict[str, str] | None = None) -> dict[str, str]:
    """Merge the surface User-Agent into a header dict. A caller-set User-Agent wins."""
    headers = {str(key): str(value) for key, value in (existing or {}).items()}
    if not any(str(key).lower() == "user-agent" for key in headers):
        headers["User-Agent"] = sandwalk_user_agent()
    return headers
