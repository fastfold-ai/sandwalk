"""Driver lookup."""

from __future__ import annotations

from agent.coding_agents.base import CodingAgentDriver
from agent.coding_agents.codex.driver import CodexDriver
from agent.coding_agents.fake import FakeDriver

_DRIVERS: dict[str, CodingAgentDriver] = {}


def get_driver(driver_id: str) -> CodingAgentDriver:
    key = (driver_id or "").strip().lower()
    if key in _DRIVERS:
        return _DRIVERS[key]
    if key == "codex":
        driver: CodingAgentDriver = CodexDriver()
    elif key == "fake":
        driver = FakeDriver()
    elif key == "claude":
        from agent.coding_agents.claude.driver import ClaudeDriver

        driver = ClaudeDriver()
    elif key == "acp":
        from agent.coding_agents.acp.driver import AcpDriver

        driver = AcpDriver()
    elif key == "builtin":
        from agent.coding_agents.builtin import BuiltinDriver

        driver = BuiltinDriver()
    else:
        raise KeyError(f"Unknown coding driver: {driver_id}")
    _DRIVERS[key] = driver
    return driver


def reset_drivers() -> None:
    _DRIVERS.clear()
