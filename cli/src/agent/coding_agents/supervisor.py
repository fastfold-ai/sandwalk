"""Track driver processes and clean them up on interrupt or shutdown."""

from __future__ import annotations

import logging
import os
import signal
from typing import Any

logger = logging.getLogger(__name__)

_PIDS: dict[str, int] = {}


def remember_pid(session_id: str, pid: int | None) -> None:
    if pid:
        _PIDS[session_id] = pid


def forget_pid(session_id: str) -> None:
    _PIDS.pop(session_id, None)


def kill_session_process(session_id: str) -> None:
    pid = _PIDS.pop(session_id, None)
    if not pid:
        return
    try:
        os.kill(pid, signal.SIGTERM)
    except OSError:
        logger.debug("process %s already gone", pid)


def supported_cli_range(driver: str) -> dict[str, Any]:
    ranges = {
        "codex": {"min": "0.40.0", "binary": "codex"},
        "claude": {"min": "1.0.0", "binary": "claude"},
    }
    return ranges.get(driver, {})
