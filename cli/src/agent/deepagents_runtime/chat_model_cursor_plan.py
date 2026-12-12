"""Models billed to a Cursor plan, through the official Cursor CLI.

Each reply is one ``agent -p`` call in ask mode, which is read-only. The call
runs in an empty folder so Cursor's agent has no project files to read. Any
Cursor API key is removed from the environment so the plan login is used.
"""

from __future__ import annotations

import os
import subprocess

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGeneration, ChatResult

from agent.config.constants import CONFIG_DIR

WORKSPACE = CONFIG_DIR / "cursor-plan-workspace"


def _plan_env() -> dict[str, str]:
    env = os.environ.copy()
    env.pop("CURSOR_API_KEY", None)
    env.pop("GROK_BUILD_API_KEY", None)
    local_bin = os.path.expanduser("~/.local/bin")
    current = env.get("PATH") or ""
    if local_bin not in current.split(":"):
        env["PATH"] = f"{local_bin}:{current}" if current else local_bin
    return env


def _prompt(messages) -> str:  # noqa: ANN001
    parts: list[str] = []
    for message in messages:
        content = getattr(message, "content", "")
        if isinstance(content, list):
            content = " ".join(
                block.get("text", "") if isinstance(block, dict) else str(block)
                for block in content
            )
        text = str(content or "").strip()
        if text:
            parts.append(text)
    return "\n\n".join(parts)


class CursorPlanChat(BaseChatModel):
    """One-shot Cursor CLI print call. Sandwalk tools are not forwarded."""

    model_name: str = "auto"

    @property
    def _llm_type(self) -> str:
        return "cursor-plan"

    def bind_tools(self, tools, **kwargs):  # noqa: ANN001
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):  # noqa: ANN001
        from agent.plan_cli import find_binary

        binary = find_binary("cursor")
        if not binary:
            content = "The Cursor CLI is not installed. Sign in with Cursor in Models."
            return ChatResult(generations=[ChatGeneration(message=AIMessage(content=content))])
        WORKSPACE.mkdir(parents=True, exist_ok=True)
        try:
            completed = subprocess.run(
                [
                    binary,
                    "-p",
                    "--mode",
                    "ask",
                    "--trust",
                    "--model",
                    self.model_name,
                    "--output-format",
                    "text",
                ],
                input=_prompt(messages),
                capture_output=True,
                text=True,
                env=_plan_env(),
                cwd=str(WORKSPACE),
                timeout=600,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            content = f"Cursor plan request failed ({exc.__class__.__name__})."
        else:
            content = (completed.stdout or "").strip()
            if not content:
                content = (completed.stderr or "").strip() or "Cursor plan returned an empty response."
        return ChatResult(generations=[ChatGeneration(message=AIMessage(content=content))])


def build_cursor_plan_chat_model(config, *, temperature: float):  # noqa: ANN001
    _ = temperature
    from agent.cursor_subscription import resolve_model_id
    from agent.model_catalog import (
        get_model_reasoning,
        model_supports_reasoning_effort,
        model_supports_reasoning_fast,
    )

    model = str(config.get("llm.model") or "auto").strip() or "auto"
    if not model_supports_reasoning_effort("cursor-plan", model):
        return CursorPlanChat(model_name=model)
    effort, fast = get_model_reasoning(
        config.get("llm.model_reasoning"),
        "cursor-plan",
        model,
        default_effort=str(config.get("llm.reasoning_effort") or "medium"),
        default_fast=bool(config.get("llm.reasoning_fast", False)),
    )
    if not model_supports_reasoning_fast("cursor-plan", model):
        fast = False
    return CursorPlanChat(model_name=resolve_model_id(model, effort, fast))
