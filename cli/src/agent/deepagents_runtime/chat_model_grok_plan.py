"""Models billed to a Grok plan, through xAI's official Grok CLI.

Each reply is one headless ``grok --prompt-file`` call. It runs in an empty
folder with a read-only sandbox, so the CLI's own agent cannot change files.
"""

from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGeneration, ChatResult

WORKSPACE = Path.home() / ".sandwalk" / "grok-plan-workspace"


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


class GrokPlanChat(BaseChatModel):
    """One-shot Grok CLI call. Sandwalk tools are not forwarded."""

    model_name: str = ""
    effort: str = ""

    @property
    def _llm_type(self) -> str:
        return "grok-plan"

    def bind_tools(self, tools, **kwargs):  # noqa: ANN001
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):  # noqa: ANN001
        from agent.grok_subscription import _env
        from agent.plan_cli import find_binary

        binary = find_binary("grok")
        if not binary:
            content = "The Grok CLI is not installed. Sign in with Grok in Models."
            return ChatResult(generations=[ChatGeneration(message=AIMessage(content=content))])
        WORKSPACE.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(
            "w", suffix=".txt", prefix="prompt-", dir=WORKSPACE, encoding="utf-8", delete=False
        ) as handle:
            handle.write(_prompt(messages))
            prompt_file = Path(handle.name)
        command = [
            binary,
            "--prompt-file",
            str(prompt_file),
            "--cwd",
            str(WORKSPACE),
            "--sandbox",
            "read-only",
            "--no-memory",
            "--no-subagents",
            "--output-format",
            "plain",
        ]
        if self.model_name:
            command.extend(["-m", self.model_name])
        if self.effort:
            command.extend(["--reasoning-effort", self.effort])
        try:
            completed = subprocess.run(
                command,
                stdin=subprocess.DEVNULL,
                capture_output=True,
                text=True,
                env=_env(),
                timeout=600,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            content = f"Grok plan request failed ({exc.__class__.__name__})."
        else:
            content = (completed.stdout or "").strip()
            if not content:
                content = (completed.stderr or "").strip() or "Grok plan returned an empty response."
        finally:
            prompt_file.unlink(missing_ok=True)
        return ChatResult(generations=[ChatGeneration(message=AIMessage(content=content))])


def build_grok_plan_chat_model(config, *, temperature: float):  # noqa: ANN001
    _ = temperature
    from agent.grok_subscription import available_model_ids
    from agent.model_catalog import get_model_reasoning, model_supports_reasoning_effort

    model = str(config.get("llm.model") or "").strip()
    effort = ""
    if model_supports_reasoning_effort("grok-plan", model):
        effort, _fast = get_model_reasoning(
            config.get("llm.model_reasoning"),
            "grok-plan",
            model,
            default_effort=str(config.get("llm.reasoning_effort") or "medium"),
            default_fast=False,
        )
    # An id this account does not list would fail. The CLI's default model answers instead.
    listed = available_model_ids()
    if listed and model not in listed:
        model = ""
    return GrokPlanChat(model_name=model, effort=effort)
