"""In-memory PTY session records."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any

from agent_server.pty_manager.osc_parser import OscParser

BUFFER_LIMIT = 2 * 1024 * 1024
# FAS-107 X4 Capa 2 · log de output persistente para restore visual.
# Guarda los últimos ~2MB de bytes crudos del PTY (independiente de si
# hay subscribers). Al reabrir la app, se hace replay al xterm nuevo
# con `xterm.write(log_bytes)` y las dims actuales del cliente — xterm
# aplica su reflow interno con las dims correctas.
OUTPUT_LOG_LIMIT = 2 * 1024 * 1024
# Trim the ring buffers only once they overshoot by this much. Slicing a
# 2 MB bytearray on every 8 KB chunk copied the whole log per read.
RING_SLACK = 256 * 1024


@dataclass
class PtyInfo:
    id: str
    session_id: str
    title: str
    cwd: str
    cols: int
    rows: int
    pid: int
    status: str = "running"
    exit_code: int | None = None
    # Coding-agent CLI in the foreground of this PTY (claude / codex /
    # opencode / fx) and the directory it runs in. None while the shell
    # itself is in the foreground. Refreshed by ``PtyAgentMixin``.
    agent: str | None = None
    agent_cwd: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "sessionId": self.session_id,
            "title": self.title,
            "cwd": self.cwd,
            "cols": self.cols,
            "rows": self.rows,
            "pid": self.pid,
            "status": self.status,
            "exitCode": self.exit_code,
            "agent": self.agent,
            "agentCwd": self.agent_cwd,
        }


@dataclass
class PtySession:
    info: PtyInfo
    master_fd: int
    # Agent command terminals ignore keystrokes from the UI.
    read_only: bool = False
    buffer: bytearray = field(default_factory=bytearray)
    # FAS-107 X4 Capa 2 · log persistente del output. Diferente de
    # `buffer` (que se drenaba cuando el WS se conectaba). Este SIEMPRE
    # crece con todo lo que el PTY escupe y se trunca por el extremo
    # más viejo cuando alcanza `OUTPUT_LOG_LIMIT`. Es el "cuaderno
    # visual" que sobrevive Cmd+Q.
    output_log: bytearray = field(default_factory=bytearray)
    subscribers: set[Any] = field(default_factory=set)
    reader_task: asyncio.Task[None] | None = None
    # FAS-107 · Fase 1b · shell integration OSC 133.
    # `osc_parser` acumula bytes que puedan ser parte de una secuencia
    # OSC en curso (los OSC pueden llegar partidos entre chunks). Devuelve
    # eventos estructurados sin mutar el stream — los bytes originales
    # siguen yendo a xterm como siempre.
    # `command_started_at` guarda el `time.monotonic()` del último OSC
    # 133 C para calcular la duración cuando llega el 133 D del siguiente
    # prompt.
    osc_parser: OscParser = field(default_factory=OscParser)
    command_started_at: float | None = None
    # Last ``time.monotonic()`` the foreground agent was probed (see
    # PtyAgentMixin). ``agent_pgid`` is the foreground process group seen
    # then; while it is unchanged the cached agent stands and ``ps`` is
    # never run. ``agent_resolving`` guards against overlapping ``ps`` calls.
    agent_probed_at: float = 0.0
    agent_pgid: int = -1
    agent_resolving: bool = False
    # Set when the shell hook (OSC 777) reported the agent. The pgrp probe
    # defers to it for a short grace window so it cannot clear the mark in
    # the gap between the hook firing and the agent process exec'ing.
    agent_from_hook_at: float = 0.0
