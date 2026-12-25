"""Static cloud model catalog data (provider → model rows)."""

from __future__ import annotations

from typing import TypedDict


class CatalogModel(TypedDict):
    id: str
    label: str
    description: str
    provider: str


# Static Anthropic + OpenAI cloud catalog (excludes OpenAI-compatible profile entry).
# New-generation models come first (enabled by default); legacy models remain in
# the catalog but are disabled by default (see DEFAULT_DISABLED_MODELS).
AVAILABLE_MODELS: dict[str, list[tuple[str, str, str]]] = {
    "anthropic": [
        (
            "claude-fable-5-2",
            "Fable 5.2",
            "Latest Fable for demanding reasoning and long-horizon agents (1M context)",
        ),
        (
            "claude-fable-5-1",
            "Fable 5.1",
            "Previous Fable for long-horizon agents and demanding reasoning (1M context)",
        ),
        (
            "claude-opus-5-5",
            "Opus 5.5",
            "Long-running agentic coding and knowledge work at Fable 5.1 level (1M context)",
        ),
        (
            "claude-opus-5",
            "Opus 5",
            "Powerful model for complex agentic coding and enterprise work (1M context)",
        ),
        ("claude-sonnet-5-5", "Sonnet 5.5", "Best combination of speed and intelligence (1M context)"),
        (
            "claude-haiku-5-5",
            "Haiku 5.5",
            "Fastest Claude for high-volume classification, extraction, and routing",
        ),
        ("claude-sonnet-5", "Sonnet 5", "Previous Sonnet, speed and intelligence balanced"),
        ("claude-fable-5", "Fable 5", "Previous Fable for long-running agents"),
        ("claude-sonnet-4-6", "Sonnet 4.6", "Fast, balanced Sonnet for most tasks"),
        # Legacy (disabled by default)
        ("claude-opus-4-8", "Opus 4.8", "Previous-generation Opus"),
        ("claude-sonnet-4-5-20250929", "Sonnet 4.5", "Previous-generation Sonnet"),
        ("claude-haiku-4-5-20251001", "Haiku 4.5", "Fastest previous-generation Anthropic option"),
        ("claude-opus-4-6", "Opus 4.6", "Previous-generation Opus"),
    ],
    "openai": [
        (
            "gpt-6.3-astra",
            "GPT-6.3 Astra",
            "Most capable GPT-6 for coding and hard end-to-end work (1.05M context)",
        ),
        ("gpt-6.2-sol", "GPT-6.2 Sol", "Near-Astra performance for complex work at lower cost"),
        ("gpt-6.1-terra", "GPT-6.1 Terra", "Balanced GPT-6.1 for everyday professional work"),
        ("gpt-6-luna", "GPT-6 Luna", "Most efficient GPT-6 for focused, high-volume tasks"),
        ("gpt-6-astra", "GPT-6 Astra", "Previous-generation Astra"),
        ("gpt-6.1-sol", "GPT-6.1 Sol", "Previous-generation Sol"),
        ("gpt-5.6-sol", "GPT-5.6 Sol", "High-speed frontier model for coding"),
        ("gpt-5.6-terra", "GPT-5.6 Terra", "Balanced GPT-5.6 for general professional work"),
        ("gpt-5.6-luna", "GPT-5.6 Luna", "GPT-5.6 variant for broader agent workloads"),
        ("gpt-5.5", "GPT-5.5", "Frontier model for coding and professional work"),
        ("gpt-5.3-codex", "Codex 5.3", "Specialized OpenAI coding model (Responses API)"),
        # Legacy (disabled by default)
        ("gpt-5.5-pro", "GPT-5.5 Pro", "Smarter, more precise GPT-5.5 variant"),
        ("gpt-5.4", "GPT-5.4", "Previous-generation model for coding and professional work"),
        ("gpt-5.4-pro", "GPT-5.4 Pro", "Smarter, more precise GPT-5.4 variant"),
        ("gpt-5.4-mini", "GPT-5.4 Mini", "Strong mini model for coding, computer use, and subagents"),
        ("gpt-5.4-nano", "GPT-5.4 Nano", "Cheapest GPT-5.4-class model for high-volume simple tasks"),
        ("gpt-5-mini", "GPT-5 Mini", "Near-frontier model for cost-sensitive low-latency workloads"),
        ("gpt-5-nano", "GPT-5 Nano", "Cheapest GPT-5-class model for simple high-volume tasks"),
    ],
    # Claude Code subscription. Same current Claude models, billed to the plan.
    "claude-plan": [
        (
            "claude-fable-5-2",
            "Fable 5.2",
            "Latest Fable on your Claude plan (1M context)",
        ),
        (
            "claude-fable-5-1",
            "Fable 5.1",
            "Previous Fable on your Claude plan (1M context)",
        ),
        (
            "claude-opus-5-5",
            "Opus 5.5",
            "Long-running agentic coding on your Claude plan (1M context)",
        ),
        (
            "claude-opus-5",
            "Opus 5",
            "Complex agentic coding on your Claude plan (1M context)",
        ),
        ("claude-sonnet-5-5", "Sonnet 5.5", "Speed and intelligence on your Claude plan (1M context)"),
        (
            "claude-haiku-5-5",
            "Haiku 5.5",
            "Fastest Claude on your Claude plan",
        ),
        ("claude-sonnet-5", "Sonnet 5", "Balanced Sonnet on your Claude plan"),
        ("claude-fable-5", "Fable 5", "Previous Fable on your Claude plan"),
    ],
    # Sign in with ChatGPT: same OpenAI models, billed to the user's Plus/Pro plan
    # via OAuth. Only the Responses-API-capable GPT-5/6 rows are offered.
    "openai-chatgpt": [
        (
            "gpt-6.3-astra",
            "GPT-6.3 Astra",
            "Most capable GPT-6 on your ChatGPT plan (1.05M context)",
        ),
        ("gpt-6.2-sol", "GPT-6.2 Sol", "Near-Astra GPT-6.2 on your ChatGPT plan"),
        ("gpt-6.1-terra", "GPT-6.1 Terra", "Balanced GPT-6.1 on your ChatGPT plan"),
        ("gpt-6-luna", "GPT-6 Luna", "Most efficient GPT-6 on your ChatGPT plan"),
        ("gpt-6-astra", "GPT-6 Astra", "Previous-generation Astra on your ChatGPT plan"),
        ("gpt-6.1-sol", "GPT-6.1 Sol", "Previous-generation Sol on your ChatGPT plan"),
        ("gpt-5.6-sol", "GPT-5.6 Sol", "High-speed frontier model on your ChatGPT plan"),
        ("gpt-5.6-terra", "GPT-5.6 Terra", "Balanced GPT-5.6 on your ChatGPT plan"),
        ("gpt-5.6-luna", "GPT-5.6 Luna", "GPT-5.6 for broader agent work on your ChatGPT plan"),
        ("gpt-5.5", "GPT-5.5", "Frontier coding model on your ChatGPT plan"),
        ("gpt-5.3-codex", "Codex 5.3", "OpenAI coding model on your ChatGPT plan"),
    ],
    "xai": [
        ("grok-4.5", "Grok 4.5", "Most intelligent and fastest xAI model"),
        ("grok-4.3", "Grok 4.3", "Fast general-purpose xAI model with 1M context"),
        ("grok-4.20", "Grok 4.20", "Reasoning-capable xAI model"),
    ],
    "google": [
        (
            "gemini-4-argon",
            "Gemini 4 Argon",
            "Flagship Gemini reasoning model for complex coding, math, and science (1M context)",
        ),
        (
            "gemini-3.1-pro-preview",
            "Gemini 3.1 Pro",
            "Most intelligent Gemini 3 for multimodal reasoning",
        ),
        ("gemini-3.5-flash", "Gemini 3.5 Flash", "Frontier-class Gemini at a fraction of the cost"),
        ("gemini-3.1-flash-lite", "Gemini 3.1 Flash-Lite", "High-volume, cost-sensitive Gemini model"),
    ],
    "moonshot": [
        (
            "kimi-k3",
            "Kimi K3",
            "Frontier Kimi with 1M context, vision, and deep reasoning",
        ),
        (
            "kimi-k2.6",
            "Kimi K2.6",
            "Multimodal Kimi with thinking and non-thinking modes (256k)",
        ),
        (
            "kimi-k2.7-code",
            "Kimi K2.7 Code",
            "Coding-focused Kimi with always-on thinking (256k)",
        ),
        (
            "kimi-k2.7-code-highspeed",
            "Kimi K2.7 Code Highspeed",
            "Faster Kimi K2.7 Code variant (~180 tok/s)",
        ),
        # Legacy (disabled by default; sunsetting for new users)
        (
            "kimi-k2.5",
            "Kimi K2.5",
            "Previous-generation multimodal Kimi (256k)",
        ),
    ],
    "nvidia": [
        (
            "nvidia/nemotron-3-ultra-550b-a55b",
            "Nemotron 3 Ultra 550B",
            "NVIDIA flagship reasoning model (NIM endpoint)",
        ),
    ],
    "deepseek": [
        (
            "deepseek-v4-flash",
            "DeepSeek V4 Flash",
            "Native DeepSeek API Flash endpoint (current revision)",
        ),
        (
            "deepseek-v4-pro",
            "DeepSeek V4 Pro",
            "Higher-capability DeepSeek for harder reasoning",
        ),
    ],
    "minimax": [
        (
            "MiniMax-M2.5",
            "MiniMax M2.5",
            "MiniMax flagship agent-capable model",
        ),
    ],
    "mistral": [
        (
            "mistral-large-latest",
            "Mistral Large",
            "Mistral flagship model for complex work",
        ),
        (
            "mistral-small-latest",
            "Mistral Small",
            "Faster, lower-cost Mistral model",
        ),
    ],
    "qwen": [
        (
            "qwen3.8-max",
            "Qwen3.8 Max",
            "Qwen Cloud flagship (1M context, image/video + reasoning)",
        ),
        (
            "qwen3.7-plus",
            "Qwen3.7 Plus",
            "Qwen Cloud balanced model (1M context, image + tools)",
        ),
        (
            "qwen3.7-max",
            "Qwen3.7 Max",
            "Qwen Cloud Qwen3.7 series max (1M context, text)",
        ),
        (
            "qwen3.7-flash",
            "Qwen3.7 Flash",
            # https://www.qwencloud.com/models/qwen3.7-flash
            "Qwen Cloud VL Flash (1M context, image/video; marketplace)",
        ),
        (
            "qwen3.6-flash",
            "Qwen3.6 Flash",
            "Qwen Cloud previous vision-language Flash (1M context, image/video)",
        ),
        (
            "deepseek-v4-flash-0731",
            "DeepSeek V4 Flash 0731",
            "DeepSeek V4 Flash Jul 2026 revision via Qwen Cloud (1M context)",
        ),
        (
            "deepseek-v4-pro",
            "DeepSeek V4 Pro",
            "DeepSeek V4 Pro via Qwen Cloud (1M context)",
        ),
        (
            "glm-5.2",
            "GLM-5.2",
            "Zhipu GLM-5.2 via Qwen Cloud (1M context)",
        ),
        (
            "qwen3-max",
            "Qwen3 Max",
            "Legacy Qwen flagship id (256k context)",
        ),
    ],
    "together": [
        (
            "thinkingmachines/Inkling",
            "Inkling",
            "Thinking Machines Inkling — multimodal (image + audio) via Together AI",
        ),
        (
            "zai-org/GLM-5.2",
            "GLM-5.2",
            "Z AI GLM-5.2 via Together AI",
        ),
        (
            "moonshotai/Kimi-K2.7-Code",
            "Kimi K2.7 Code",
            "Moonshot Kimi K2.7 Code via Together AI",
        ),
        (
            "moonshotai/Kimi-K2.6",
            "Kimi K2.6",
            "Moonshot Kimi K2.6 via Together AI",
        ),
        (
            "deepseek-ai/DeepSeek-V4-Pro",
            "DeepSeek V4 Pro",
            "DeepSeek V4 Pro via Together AI",
        ),
        # Llama 4 (Maverick/Scout) is dedicated-endpoint-only on Together now
        # (HTTP 400 model_not_available on serverless) — not curated.
    ],
    # Curated defaults + a few opt-in highlights. Full tool-capable catalog is
    # also discovered live (discover_models=true); new discoveries start disabled.
    "openrouter": [
        (
            "anthropic/claude-fable-5.1",
            "Claude Fable 5.1",
            "Anthropic Fable 5.1 via OpenRouter",
        ),
        (
            "anthropic/claude-opus-5",
            "Claude Opus 5",
            "Anthropic flagship via OpenRouter",
        ),
        (
            "anthropic/claude-sonnet-5",
            "Claude Sonnet 5",
            "Anthropic — default OpenRouter pick for agents",
        ),
        (
            "anthropic/claude-haiku-4.5",
            "Claude Haiku 4.5",
            "Anthropic — fast / cheap Claude via OpenRouter",
        ),
        (
            "openai/gpt-6-astra",
            "GPT-6 Astra",
            "OpenAI GPT-6 Astra via OpenRouter (1M, no temperature)",
        ),
        (
            "openai/gpt-5.6-terra",
            "GPT-5.6 Terra",
            "OpenAI GPT-5.6 Terra via OpenRouter",
        ),
        (
            "openai/gpt-5.6-luna",
            "GPT-5.6 Luna",
            "OpenAI GPT-5.6 Luna via OpenRouter",
        ),
        (
            "openai/gpt-5.6-luna-pro",
            "GPT-5.6 Luna Pro",
            "OpenAI GPT-5.6 Luna Pro via OpenRouter",
        ),
        (
            "google/gemini-3.5-flash",
            "Gemini 3.5 Flash",
            "Google — fast Gemini 3.5 via OpenRouter",
        ),
        (
            "google/gemini-2.5-pro",
            "Gemini 2.5 Pro",
            "Google flagship via OpenRouter",
        ),
        (
            "x-ai/grok-4.5",
            "Grok 4.5",
            "xAI flagship via OpenRouter",
        ),
        (
            "deepseek/deepseek-v4-pro",
            "DeepSeek V4 Pro",
            "DeepSeek flagship via OpenRouter (text-only, 1M)",
        ),
        (
            "deepseek/deepseek-v4-flash-0731",
            "DeepSeek V4 Flash 0731",
            "DeepSeek V4 Flash Jul 2026 via OpenRouter (text-only, 1M)",
        ),
        (
            "thinkingmachines/inkling",
            "Inkling",
            "Thinking Machines Inkling via OpenRouter",
        ),
        (
            "qwen/qwen3.7-flash",
            "Qwen3.7 Flash",
            "Alibaba Qwen3.7 Flash via OpenRouter",
        ),
        (
            "moonshotai/kimi-k3",
            "Kimi K3",
            "Moonshot Kimi K3 via OpenRouter",
        ),
        (
            "moonshotai/kimi-k2.6",
            "Kimi K2.6",
            "Moonshot Kimi via OpenRouter",
        ),
        (
            "mistralai/mistral-large-2512",
            "Mistral Large",
            "Mistral flagship via OpenRouter",
        ),
        (
            "z-ai/glm-5.2",
            "GLM 5.2",
            "Z.ai GLM 5.2 via OpenRouter",
        ),
        (
            "xiaomi/mimo-v2.5",
            "MiMo V2.5",
            "Xiaomi MiMo V2.5 via OpenRouter",
        ),
        # Optional / previous gen (disabled by default)
        (
            "anthropic/claude-opus-5-fast",
            "Claude Opus 5 Fast",
            "Anthropic Opus 5 fast variant via OpenRouter",
        ),
        (
            "anthropic/claude-sonnet-4.6",
            "Claude Sonnet 4.6",
            "Previous Sonnet via OpenRouter",
        ),
        (
            "anthropic/claude-sonnet-4.5",
            "Claude Sonnet 4.5",
            "Previous Sonnet via OpenRouter",
        ),
        (
            "anthropic/claude-opus-4.6",
            "Claude Opus 4.6",
            "Previous Opus via OpenRouter",
        ),
        (
            "openai/gpt-5.6-sol",
            "GPT-5.6 Sol",
            "OpenAI GPT-5.6 Sol via OpenRouter",
        ),
        (
            "openai/gpt-5.2",
            "GPT-5.2",
            "Previous OpenAI flagship via OpenRouter",
        ),
        (
            "openai/gpt-4o-mini",
            "GPT-4o Mini",
            "OpenAI — fast / cheap via OpenRouter",
        ),
        (
            "google/gemini-2.5-flash",
            "Gemini 2.5 Flash",
            "Previous Gemini Flash via OpenRouter",
        ),
        (
            "deepseek/deepseek-v4-flash",
            "DeepSeek V4 Flash 0423",
            "DeepSeek V4 Flash Apr 2026 preview via OpenRouter (text-only, 1M)",
        ),
        (
            "deepseek/deepseek-chat-v3.1",
            "DeepSeek Chat V3.1",
            "Previous DeepSeek via OpenRouter",
        ),
        (
            "thinkingmachines/inkling-small",
            "Inkling Small",
            "Thinking Machines Inkling Small via OpenRouter",
        ),
        (
            "meta/muse-spark-1.1",
            "Muse Spark 1.1",
            "Meta Muse Spark via OpenRouter",
        ),
        (
            "qwen/qwen3.7-plus",
            "Qwen3.7 Plus",
            "Alibaba Qwen3.7 Plus via OpenRouter",
        ),
        (
            "qwen/qwen3.7-max",
            "Qwen3.7 Max",
            "Alibaba Qwen3.7 Max via OpenRouter",
        ),
        (
            "qwen/qwen3-max",
            "Qwen3 Max",
            "Previous Qwen flagship via OpenRouter",
        ),
        (
            "moonshotai/kimi-k2.7-code",
            "Kimi K2.7 Code",
            "Moonshot Kimi K2.7 Code via OpenRouter",
        ),
        (
            "moonshotai/kimi-k2",
            "Kimi K2",
            "Previous Kimi via OpenRouter",
        ),
        (
            "nvidia/nemotron-3-ultra-550b-a55b:free",
            "Nemotron 3 Ultra Free",
            "NVIDIA Nemotron 3 Ultra free tier via OpenRouter",
        ),
    ],
    "bedrock": [
        (
            "us.anthropic.claude-sonnet-4-6",
            "Claude Sonnet 4.6",
            "Anthropic Sonnet via Amazon Bedrock (cross-region inference profile)",
        ),
        (
            "us.amazon.nova-pro-v1:0",
            "Nova Pro",
            "Amazon Nova Pro via Bedrock",
        ),
        (
            "us.amazon.nova-lite-v1:0",
            "Nova Lite",
            "Amazon Nova Lite via Bedrock — faster / cheaper",
        ),
    ],
    "cerebras": [
        (
            "gpt-oss-120b",
            "GPT-OSS 120B",
            "Open GPT-OSS 120B on Cerebras public endpoints",
        ),
        (
            "gemma-4-31b",
            "Gemma 4 31B",
            "Google Gemma 4 31B on Cerebras public endpoints",
        ),
    ],
    "groq": [
        (
            "llama-3.3-70b-versatile",
            "Llama 3.3 70B",
            "Meta Llama 3.3 70B on Groq LPU",
        ),
        (
            "openai/gpt-oss-120b",
            "GPT-OSS 120B",
            "Open GPT-OSS 120B on Groq",
        ),
        (
            "qwen/qwen3-32b",
            "Qwen 3 32B",
            "Alibaba Qwen 3 32B on Groq",
        ),
        (
            "meta-llama/llama-4-scout-17b-16e-instruct",
            "Llama 4 Scout",
            "Meta Llama 4 Scout — vision-capable on Groq",
        ),
        (
            "llama-3.1-8b-instant",
            "Llama 3.1 8B Instant",
            "Fast small Llama on Groq",
        ),
    ],
    "fireworks": [
        (
            "accounts/fireworks/models/llama-v3p3-70b-instruct",
            "Llama 3.3 70B",
            "Meta Llama 3.3 70B Instruct on Fireworks",
        ),
        (
            "accounts/fireworks/models/qwen3-235b-a22b",
            "Qwen 3 235B",
            "Alibaba Qwen 3 235B on Fireworks",
        ),
        (
            "accounts/fireworks/models/kimi-k2-instruct",
            "Kimi K2",
            "Moonshot Kimi K2 Instruct on Fireworks",
        ),
        (
            "accounts/fireworks/models/llama-v3p1-8b-instruct",
            "Llama 3.1 8B",
            "Fast small Llama on Fireworks",
        ),
    ],
    "meta": [
        (
            "muse-wonder-1.0",
            "Muse Wonder 1.0",
            "Meta's most capable model for complex coding and long-horizon agents (1M context)",
        ),
        (
            "muse-spark-1.3",
            "Muse Spark 1.3",
            "Frontier Meta reasoning model with multimodal inputs and tool calling (1M context)",
        ),
        (
            "muse-spark-1.2",
            "Muse Spark 1.2",
            "Multimodal Meta reasoning model with full audio, video, image, and PDF support (1M context)",
        ),
        (
            "muse-spark-1.1",
            "Muse Spark 1.1",
            "Previous Muse Spark release on Meta Model API (1M context)",
        ),
    ],
    # Listed last so a shared id still resolves to its native provider.
    # Cursor plan, through the official Cursor CLI. Effort and Fast are added to
    # the id at send time (``grok-4.7`` + medium + fast → ``grok-4.7-medium-fast``).
    "cursor-plan": [
        ("auto", "Auto", "Cursor picks the model on your Cursor plan"),
        ("composer-2.5", "Composer 2.5", "Cursor's own coding model on your Cursor plan"),
        ("composer-2.5-fast", "Composer 2.5 Fast", "Faster Composer on your Cursor plan"),
        ("claude-fable-5-2", "Fable 5.2", "Latest Fable on your Cursor plan (1M context)"),
        ("claude-opus-5-5", "Opus 5.5", "Opus 5.5 on your Cursor plan (1M context)"),
        ("claude-sonnet-5-5", "Sonnet 5.5", "Sonnet 5.5 on your Cursor plan"),
        ("claude-haiku-5-5", "Haiku 5.5", "Fastest Claude on your Cursor plan"),
        ("gpt-6.3-astra", "GPT-6.3 Astra", "GPT-6.3 Astra on your Cursor plan"),
        ("gpt-6.2-sol", "GPT-6.2 Sol", "GPT-6.2 Sol on your Cursor plan"),
        ("gpt-5.6-sol", "GPT-5.6 Sol", "GPT-5.6 Sol on your Cursor plan (1M context)"),
        ("gpt-5.3-codex", "Codex 5.3", "Codex 5.3 on your Cursor plan"),
        ("grok-4.7", "Grok 4.7", "Grok 4.7 on your Cursor plan"),
        ("gemini-4-neon", "Gemini 4 Neon", "Gemini 4 Neon on your Cursor plan"),
        ("muse-wonder-1.0", "Muse Wonder 1.0", "Muse Wonder on your Cursor plan"),
        ("kimi-k3", "Kimi K3", "Kimi K3 on your Cursor plan"),
    ],
    # Grok plan, through xAI's official Grok CLI. A model the account does not
    # list falls back to the CLI's default model.
    "grok-plan": [
        ("grok-4.7", "Grok 4.7", "Latest Grok on your Grok plan"),
        ("grok-4.6", "Grok 4.6", "Grok 4.6 on your Grok plan"),
        ("grok-4.5", "Grok 4.5", "Grok 4.5 on your Grok plan"),
    ],
    # Google plan, through the Antigravity CLI. A model the account does not
    # list falls back to the CLI's default model.
    # Free OpenCode models. Only the OpenCode CLI is allowed to call them.
    "opencode-plan": [
        ("deepseek-v4.1-flash-free", "DeepSeek V4.1 Flash Free", "Free open-source model"),
        ("glm-5.3-flash-free", "GLM 5.3 Flash Free", "Free open-source model"),
        ("big-pickle", "Big Pickle", "Free open-source model"),
        ("mimo-v2.6-flash-free", "MiMo V2.6 Flash Free", "Free open-source model"),
        ("nemotron-3.5-super-vl-free", "Nemotron 3.5 Super VL Free", "Free open-source model"),
    ],
    "google-plan": [
        ("gemini-4-neon", "Gemini 4 Neon", "Gemini 4 Neon on your Google plan"),
        ("gemini-4-carbon", "Gemini 4 Carbon", "Gemini 4 Carbon on your Google plan"),
        ("gemini-4-hydrogen", "Gemini 4 Hydrogen", "Gemini 4 Hydrogen on your Google plan"),
        ("gemini-4-argon", "Gemini 4 Argon", "Gemini 4 Argon on your Google plan"),
    ],
}

# Bump when the default-enabled set changes so existing configs get migrated once.
# Also bump when curated OpenRouter models become default-enabled so prior
# discovery-seeded hides are cleared (see Config._migrate_catalog_defaults).
CATALOG_DEFAULTS_VERSION = 17

# Models present in the catalog but hidden by default. Users can re-enable them
# from Dashboard → Models; toggling simply removes them from the hidden list.
DEFAULT_DISABLED_MODELS: frozenset[str] = frozenset(
    {
        "claude-opus-4-8",
        "claude-sonnet-4-5-20250929",
        "claude-haiku-4-5-20251001",
        "claude-opus-4-6",
        "gpt-5.5-pro",
        "gpt-5.4",
        "gpt-5.4-pro",
        "gpt-5.4-mini",
        "gpt-5.4-nano",
        "gpt-5-mini",
        "gpt-5-nano",
        "kimi-k2.5",
        # OpenRouter optional / previous-gen (full vendor/model ids)
        "anthropic/claude-opus-5-fast",
        "anthropic/claude-sonnet-4.6",
        "anthropic/claude-sonnet-4.5",
        "anthropic/claude-opus-4.6",
        "openai/gpt-5.6-sol",
        "openai/gpt-5.2",
        "openai/gpt-4o-mini",
        "google/gemini-2.5-flash",
        "deepseek/deepseek-v4-flash",
        "deepseek/deepseek-chat-v3.1",
        "thinkingmachines/inkling-small",
        "meta/muse-spark-1.1",
        # Only Flash: OpenRouter → Alibaba returns model_not_found. Plus/Max stay on.
        "qwen/qwen3.7-flash",
        "moonshotai/kimi-k2.7-code",
        "moonshotai/kimi-k2",
        "nvidia/nemotron-3-ultra-550b-a55b:free",
    }
)

CUSTOM_OPENAI_COMPATIBLE_ENTRY = (
    "__custom_openai_compatible__",
    "OpenAI-compatible profiles",
    "Use, add, or edit Ollama/Unsloth/oMLX/custom OpenAI-compatible profiles",
)
