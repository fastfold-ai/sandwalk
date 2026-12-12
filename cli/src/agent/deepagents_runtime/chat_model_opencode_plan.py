"""Free OpenCode models, through the official OpenCode CLI.

Sandwalk tools are not forwarded. Paid models stay on the API key.
"""

from __future__ import annotations

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGeneration, ChatResult

from agent.opencode_plan import run_prompt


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


class OpenCodePlanChat(BaseChatModel):
    model_name: str = ""

    @property
    def _llm_type(self) -> str:
        return "opencode-plan"

    def bind_tools(self, tools, **kwargs):  # noqa: ANN001
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):  # noqa: ANN001
        from agent.plan_cli import find_binary

        binary = find_binary("opencode")
        if not binary:
            content = "The OpenCode CLI is not installed. Sign in with OpenCode in Models."
        else:
            content = run_prompt(binary, self.model_name, _prompt(messages))
        return ChatResult(generations=[ChatGeneration(message=AIMessage(content=content))])


def build_opencode_plan_chat_model(config, *, temperature: float):  # noqa: ANN001
    _ = temperature
    model = str(config.get("llm.model") or "").strip()
    return OpenCodePlanChat(model_name=model)
