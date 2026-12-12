"""Paths, logger, and regex constants shared across the config package."""

import logging
import re
from pathlib import Path

CONFIG_DIR = Path.home() / ".sandwalk"
CONFIG_FILE = CONFIG_DIR / "config.json"
CONFIG_BACKUP_FILE = CONFIG_DIR / "config.json.bak"
# Previous install locations — kept for one-time migration and allowlists.
LEGACY_FASTFOLD_DIR = Path.home() / ".fastfold-cli"
LEGACY_CT_DIR = Path.home() / ".ct"
LEGACY_CONFIG_DIRS = (LEGACY_FASTFOLD_DIR, LEGACY_CT_DIR)
VALID_LLM_PROVIDERS = frozenset(
    {
        "anthropic",
        "openai",
        "xai",
        "google",
        "moonshot",
        "nvidia",
        "opencode",
        # Free OpenCode models. Chats run through the official OpenCode CLI.
        "opencode-plan",
        "deepseek",
        "minimax",
        "mistral",
        "qwen",
        "together",
        "openrouter",
        "bedrock",
        "cerebras",
        "groq",
        "fireworks",
        "meta",
        # Sign in with ChatGPT: OAuth-backed OpenAI Responses API (no API key).
        "openai-chatgpt",
        # Claude Code subscription. Chats run through the official Claude CLI.
        "claude-plan",
        # Cursor subscription. Chats run through the official Cursor CLI.
        "cursor-plan",
        # Grok subscription. Chats run through xAI's official Grok CLI.
        "grok-plan",
        # Google plan. Chats run through the Antigravity CLI.
        "google-plan",
    }
)

logger = logging.getLogger("config")
OPENAI_API_KEY_PATTERN = re.compile(r"^sk-[A-Za-z0-9_-]{6,}$")
ANTHROPIC_API_KEY_PATTERN = re.compile(r"^sk-ant-[A-Za-z0-9_-]{6,}$")
OPENAI_PROFILE_BACKENDS = frozenset(
    {"openai", "ollama", "unsloth", "omlx", "ds4", "llama_cpp", "llama", "lm_studio", "other"}
)
_UNSET = object()
