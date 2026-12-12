"""Models billed to a Google plan, through the official Antigravity CLI.

Each reply is one ``agy --print -`` call. The prompt is on stdin. The CLI
runs in its normal mode inside an empty folder, so it is not stuck in plan mode.
"""

from __future__ import annotations

import subprocess

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGeneration, ChatResult

from agent.google_subscription import WORKSPACE, _env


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


class GooglePlanChat(BaseChatModel):
    """One-shot Antigravity CLI call. Sandwalk tools are not forwarded."""

    model_name: str = ""
    effort: str = ""

    @property
    def _llm_type(self) -> str:
        return "google-plan"

    def bind_tools(self, tools, **kwargs):  # noqa: ANN001
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):  # noqa: ANN001
        from agent.plan_cli import find_binary

        binary = find_binary("google")
        if not binary:
            content = "The Google CLI is not installed. Sign in with Google in Models."
            return ChatResult(generations=[ChatGeneration(message=AIMessage(content=content))])
        WORKSPACE.mkdir(parents=True, exist_ok=True)
        command = [
            binary,
            "--print",
            "-",
            "--sandbox",
            "--output-format",
            "text",
            "--add-dir",
            str(WORKSPACE),
        ]
        if self.model_name:
            command.extend(["--model", self.model_name])
        if self.effort:
            command.extend(["--effort", self.effort])
        try:
            completed = subprocess.run(
                command,
                input=_prompt(messages),
                capture_output=True,
                text=True,
                env=_env(),
                cwd=str(WORKSPACE),
                timeout=600,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            content = f"Google plan request failed ({exc.__class__.__name__})."
        else:
            content = (completed.stdout or "").strip()
            if not content:
                content = (completed.stderr or "").strip() or "Google plan returned an empty response."
        return ChatResult(generations=[ChatGeneration(message=AIMessage(content=content))])


def build_google_plan_chat_model(config, *, temperature: float):  # noqa: ANN001
    _ = temperature
    from agent.google_subscription import available_model_ids
    from agent.model_catalog import get_model_reasoning, model_supports_reasoning_effort

    model = str(config.get("llm.model") or "").strip()
    effort = ""
    if model_supports_reasoning_effort("google-plan", model):
        effort, _fast = get_model_reasoning(
            config.get("llm.model_reasoning"),
            "google-plan",
            model,
            default_effort=str(config.get("llm.reasoning_effort") or "medium"),
            default_fast=False,
        )
    listed = available_model_ids()
    if listed and model not in listed:
        model = ""
    return GooglePlanChat(model_name=model, effort=effort)
