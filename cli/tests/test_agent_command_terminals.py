"""Agent shell commands open as terminal tabs."""

from __future__ import annotations

from agent_server.agent_command_terminals import (
    command_is_background,
    plain_terminal_text,
    strip_background_marker,
)


def test_background_marker_detects_trailing_ampersand() -> None:
    assert command_is_background("pnpm dev &")
    assert command_is_background("sleep 10", background=True)
    assert not command_is_background("echo a && echo b")
    assert not command_is_background("pytest -q")


def test_strip_background_marker() -> None:
    assert strip_background_marker("pnpm dev &") == "pnpm dev"
    assert strip_background_marker("echo a && echo b") == "echo a && echo b"


def test_plain_terminal_text_strips_ansi_and_crlf() -> None:
    raw = b"\x1b[32mok\x1b[0m\r\nnext\r\n"
    assert plain_terminal_text(raw) == "ok\nnext\n"
