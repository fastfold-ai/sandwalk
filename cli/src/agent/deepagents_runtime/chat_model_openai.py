"""OpenAI cloud/compatible chat model construction for the deepagents runtime."""

from __future__ import annotations

# LangChain's openai default is 120s between parsed stream chunks. Reasoning
# models (Grok, etc.) often pause longer mid-response while TCP stayalives
# still look healthy — 300s keeps the stall guard without failing healthy runs.
STREAM_CHUNK_TIMEOUT_S = 300.0
OPENAI_CLOUD_BASE_URL = "https://api.openai.com/v1"


def _active_compatible_backend(config) -> str | None:
    """Return the active OpenAI-compatible profile backend, if any."""
    try:
        profile = config.get_openai_profile()
    except Exception:  # noqa: BLE001
        profile = None
    if not isinstance(profile, dict):
        return None
    backend = str(profile.get("backend") or "").strip().lower() or None
    if backend in {None, "", "openai"}:
        return None
    return backend


def build_openai_chat_model(config, *, temperature: float):
    from langchain.chat_models import init_chat_model

    from agent.config import Config
    from agent.model_catalog import (
        clamp_effort_to_model,
        compatible_profile_supports_thinking,
        effective_reasoning_effort,
        effective_unsloth_enable_thinking,
        get_model_reasoning,
        model_supports_reasoning_effort,
        openai_model_requires_responses_api,
    )
    from agent.model_catalog.param_heal import apply_effort_floor, get_param_heal

    model = str(config.get("llm.model") or "gpt-5.6-sol").strip()
    base_url = config.llm_openai_base_url()
    # Default to chat completions for OpenAI-compatible local endpoints
    # (Ollama, LM Studio, vLLM, ...). Codex + GPT-5.6 on OpenAI cloud need
    # Responses (tools + reasoning_effort are rejected on chat completions).
    is_openai_cloud = (not base_url) or Config._is_openai_managed_base_url(base_url)
    if is_openai_cloud and model.lower().startswith("openai/"):
        # A composer id like openai/gpt-6-luna is the OpenRouter form. The
        # cloud API wants the bare id, and the prefixed form has no Effort
        # options and fails the request.
        model = model.split("/", 1)[1]
    heal = get_param_heal(config.get("llm.param_heals"), "openai", model)
    kwargs = {}
    # GPT-5 / GPT-6 reject a custom temperature; learned heals do the same.
    model_l = str(model).strip().lower()
    omits_temp = (
        heal["omit_temperature"]
        or model_l.startswith("gpt-5")
        or model_l.startswith("gpt-6")
    )
    if not omits_temp:
        kwargs["temperature"] = temperature
    api_key = config.llm_api_key("openai")
    if api_key:
        kwargs["api_key"] = api_key
    elif not is_openai_cloud:
        # Llama, Ollama, and other local servers ignore the key. The OpenAI
        # SDK still refuses to start unless one is present.
        kwargs["api_key"] = "sandwalk-local"
    if base_url:
        kwargs["base_url"] = base_url
    elif is_openai_cloud:
        # Pin the cloud endpoint. Left unset, the OpenAI SDK reads
        # OPENAI_BASE_URL from the process, which the server syncs from the
        # user's default profile; with Llama as default that sent every
        # GPT chat to localhost:9931 and failed with "model not found".
        kwargs["base_url"] = OPENAI_CLOUD_BASE_URL
    use_responses = bool(
        is_openai_cloud and openai_model_requires_responses_api(model)
    )
    kwargs["use_responses_api"] = use_responses
    # Ask OpenAI-compatible servers (oMLX, Ollama, Unsloth, …) to include
    # usage on the final stream chunk so local models don't report 0 tokens.
    kwargs["stream_usage"] = True
    kwargs["stream_chunk_timeout"] = STREAM_CHUNK_TIMEOUT_S
    kwargs["max_retries"] = 5
    from agent.client_identity import sandwalk_http_headers

    kwargs["default_headers"] = sandwalk_http_headers()
    if (
        is_openai_cloud
        and not heal["omit_reasoning"]
        and model_supports_reasoning_effort("openai", model)
    ):
        effort, fast = get_model_reasoning(
            config.get("llm.model_reasoning"),
            "openai",
            model,
            default_effort=str(config.get("llm.reasoning_effort") or "medium"),
            default_fast=bool(config.get("llm.reasoning_fast", False)),
        )
        kwargs["reasoning_effort"] = apply_effort_floor(
            effective_reasoning_effort(
                effort=clamp_effort_to_model("openai", model, effort),
                fast=fast,
                model_id=model,
            ),
            heal,
        )
    elif not is_openai_cloud:
        backend = _active_compatible_backend(config)
        if compatible_profile_supports_thinking(backend):
            effort, fast = get_model_reasoning(
                config.get("llm.model_reasoning"),
                "local",
                model,
                default_effort=str(config.get("llm.reasoning_effort") or "medium"),
                default_fast=bool(config.get("llm.reasoning_fast", False)),
            )
            enable_thinking = effective_unsloth_enable_thinking(
                effort=effort, fast=fast
            )
            kwargs["extra_body"] = {"enable_thinking": enable_thinking}
    return init_chat_model(f"openai:{model}", **kwargs)
