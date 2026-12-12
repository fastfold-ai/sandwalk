"""Cursor plan label comes from the official CLI, never from a token."""

from agent.cursor_subscription import resolve_model_id, tier_from_about

_IDS = frozenset(
    {
        "grok-4.7-medium",
        "grok-4.7-medium-fast",
        "grok-4.7-high",
        "gpt-5.3-codex",
        "gpt-5.3-codex-fast",
        "gpt-5.3-codex-high",
        "kimi-k3-low",
        "kimi-k3-high",
        "gemini-4-neon-medium",
    }
)


def test_resolve_model_id_adds_effort_and_fast() -> None:
    assert resolve_model_id("grok-4.7", "medium", True, _IDS) == "grok-4.7-medium-fast"
    assert resolve_model_id("grok-4.7", "high", False, _IDS) == "grok-4.7-high"


def test_resolve_model_id_uses_the_plain_id_for_cursors_default_effort() -> None:
    assert resolve_model_id("gpt-5.3-codex", "medium", False, _IDS) == "gpt-5.3-codex"
    assert resolve_model_id("gpt-5.3-codex", "medium", True, _IDS) == "gpt-5.3-codex-fast"


def test_resolve_model_id_falls_back_to_a_listed_effort() -> None:
    assert resolve_model_id("kimi-k3", "medium", False, _IDS) == "kimi-k3-high"
    assert resolve_model_id("gemini-4-neon", "medium", True, _IDS) == "gemini-4-neon-medium"
    assert resolve_model_id("auto", "medium", False, frozenset()) == "auto"


def test_tier_from_about_reads_ultra() -> None:
    text = """
About Cursor CLI

CLI Version         2026.12.10
Subscription Tier   Ultra
User Email          person@example.com
"""
    assert tier_from_about(text) == "ultra"


def test_tier_from_about_ignores_a_missing_tier() -> None:
    assert tier_from_about("Logged in as person@example.com\n") is None
