"""Claude models billed to a Claude Pro/Max plan, through the official CLI.

The Anthropic API key is removed from the environment so Claude Code uses the
subscription login instead of that key.
"""

from __future__ import annotations

import os
import subprocess

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGeneration, ChatResult


def _subscription_env() -> dict[str, str]:
    env = os.environ.copy()
    env.pop("ANTHROPIC_API_KEY", None)
    env.pop("ANTHROPIC_AUTH_TOKEN", None)
    return env


def _prompt(messages) -> str:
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


class ClaudePlanChat(BaseChatModel):
    """One-shot Claude Code print call. Sandwalk tools are not forwarded."""

    model_name: str = "claude-sonnet-5"
    effort: str = ""

    @property
    def _llm_type(self) -> str:
        return "claude-plan"

    def bind_tools(self, tools, **kwargs):  # noqa: ANN001
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):  # noqa: ANN001
        prompt = _prompt(messages)
        try:
            command = [
                "claude",
                "-p",
                "--model",
                self.model_name,
                "--permission-prompts",
                "none",
                "--no-session-persistence",
            ]
            if self.effort:
                command.extend(["--effort", self.effort])
            completed = subprocess.run(
                command,
                input=prompt,
                capture_output=True,
                text=True,
                env=_subscription_env(),
                timeout=600,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            content = f"Claude plan request failed ({exc.__class__.__name__})."
        else:
            content = (completed.stdout or "").strip()
            if not content:
                content = (completed.stderr or "").strip() or "Claude plan returned an empty response."
        return ChatResult(generations=[ChatGeneration(message=AIMessage(content=content))])


def build_claude_plan_chat_model(config, *, temperature: float):
    _ = temperature
    from agent.model_catalog import (
        effective_anthropic_effort,
        get_model_reasoning,
        model_supports_reasoning_effort,
    )

    model = str(config.get("llm.model") or "claude-sonnet-5").strip() or "claude-sonnet-5"
    effort = ""
    if model_supports_reasoning_effort("claude-plan", model):
        stored, fast = get_model_reasoning(
            config.get("llm.model_reasoning"),
            "claude-plan",
            model,
            default_effort=str(config.get("llm.reasoning_effort") or "medium"),
            default_fast=bool(config.get("llm.reasoning_fast", False)),
        )
        effort = effective_anthropic_effort(effort=stored, fast=fast)
    return ClaudePlanChat(model_name=model, effort=effort)
