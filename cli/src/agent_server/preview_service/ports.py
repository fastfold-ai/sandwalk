"""Detect local HTTP servers started from a coding thread."""

from __future__ import annotations

import os
import re
import subprocess
from typing import Any

_LISTEN = re.compile(
    r"^(?P<cmd>\S+)\s+(?P<pid>\d+)\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+(?P<name>\S+)"
)


def list_listening_servers() -> list[dict[str, Any]]:
    try:
        proc = subprocess.run(
            ["lsof", "-nP", "-iTCP", "-sTCP:LISTEN"],
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError:
        return []
    servers: list[dict[str, Any]] = []
    seen: set[tuple[int, int]] = set()
    for line in proc.stdout.splitlines()[1:]:
        match = _LISTEN.match(line)
        if not match:
            continue
        name = match.group("name")
        if ":" not in name:
            continue
        host, port_s = name.rsplit(":", 1)
        if host not in {"127.0.0.1", "localhost", "*", "[::1]", "::1"}:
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
                "command": match.group("cmd"),
                "url": f"http://127.0.0.1:{port}",
                "host": "127.0.0.1",
            }
        )
    servers.sort(key=lambda row: int(row["port"]))
    return servers


def stop_server(pid: int) -> None:
    os.kill(pid, 15)
