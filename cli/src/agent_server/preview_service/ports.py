"""Find local HTTP servers started from a chat's folder.

A machine has many listening processes (Docker, editors, system services).
Only the ones whose working directory is inside the chat's folder are the
chat's dev servers, so that is the filter. The same check guards stopping a
process: nothing outside the chat's folder can be stopped through this API.
"""

from __future__ import annotations

import os
import re
import signal
import subprocess
from pathlib import Path
from typing import Any

_LISTEN = re.compile(
    r"^(?P<cmd>\S+)\s+(?P<pid>\d+)\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+(?P<name>\S+)"
)
_LOCAL_HOSTS = {"127.0.0.1", "localhost", "*", "[::1]", "::1"}


def _run(args: list[str]) -> str:
    try:
        proc = subprocess.run(args, capture_output=True, text=True, check=False, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return proc.stdout or ""


def parse_listening(output: str) -> list[dict[str, Any]]:
    """Rows of ``lsof -nP -iTCP -sTCP:LISTEN`` bound to this machine only."""
    servers: list[dict[str, Any]] = []
    seen: set[tuple[int, int]] = set()
    for line in output.splitlines()[1:]:
        match = _LISTEN.match(line)
        if not match:
            continue
        name = match.group("name")
        if ":" not in name:
            continue
        host, port_s = name.rsplit(":", 1)
        if host not in _LOCAL_HOSTS:
            continue
        try:
            port = int(port_s)
            pid = int(match.group("pid"))
        except ValueError:
            continue
        if port < 1024 or (pid, port) in seen:
            continue
        seen.add((pid, port))
        servers.append(
            {
                "port": port,
                "pid": pid,
                # lsof escapes spaces in command names as ``\x20``.
                "command": match.group("cmd").replace("\\x20", " "),
                "url": f"http://localhost:{port}",
                "host": "localhost",
            }
        )
    servers.sort(key=lambda row: int(row["port"]))
    return servers


def list_listening_servers() -> list[dict[str, Any]]:
    return parse_listening(_run(["lsof", "-nP", "-iTCP", "-sTCP:LISTEN"]))


def parse_cwds(output: str) -> dict[int, str]:
    """``lsof -Fpn`` output: a ``p<pid>`` line, then its ``n<path>`` line."""
    cwds: dict[int, str] = {}
    pid: int | None = None
    for line in output.splitlines():
        if line.startswith("p"):
            try:
                pid = int(line[1:])
            except ValueError:
                pid = None
        elif line.startswith("n") and pid is not None:
            cwds[pid] = line[1:]
    return cwds


def process_cwds(pids: list[int]) -> dict[int, str]:
    if not pids:
        return {}
    joined = ",".join(str(pid) for pid in sorted(set(pids)))
    return parse_cwds(_run(["lsof", "-a", "-d", "cwd", "-p", joined, "-Fpn"]))


def _inside(path: str, root: Path) -> bool:
    try:
        resolved = Path(path).resolve()
    except OSError:
        return False
    return resolved == root or root in resolved.parents


def list_session_servers(root: str | os.PathLike[str]) -> list[dict[str, Any]]:
    """Servers whose process runs from ``root`` or a folder below it."""
    try:
        base = Path(root).expanduser().resolve()
    except OSError:
        return []
    servers = list_listening_servers()
    cwds = process_cwds([int(row["pid"]) for row in servers])
    own = os.getpid()
    return [
        row
        for row in servers
        if int(row["pid"]) != own and _inside(cwds.get(int(row["pid"]), ""), base)
    ]


def stop_session_server(root: str | os.PathLike[str], pid: int) -> bool:
    """Stop ``pid`` only when it is one of the folder's servers."""
    if not any(int(row["pid"]) == pid for row in list_session_servers(root)):
        return False
    os.kill(pid, signal.SIGTERM)
    return True
