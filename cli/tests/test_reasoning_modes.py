"""Effort levels and modes per OpenAI model."""

from __future__ import annotations

import pytest

from agent.model_catalog import (
    clamp_effort_to_model,
    effective_reasoning_effort,
    normalize_reasoning_effort,
    reasoning_effort_options,
)


@pytest.mark.parametrize(
    ("provider", "model", "expected"),
    [
        ("openai", "gpt-5.5", ["low", "medium", "high"]),
        ("openai", "gpt-5.6-sol", ["low", "medium", "high", "xhigh", "max"]),
        ("openai", "gpt-6.2-sol", ["low", "medium", "high", "xhigh", "max", "ultra"]),
        ("openai", "gpt-6.3-astra", ["low", "medium", "high", "xhigh", "max", "ultra"]),
        ("openai-chatgpt", "gpt-6.3-astra", ["low", "medium", "high", "xhigh", "max", "ultra"]),
        ("openrouter", "openai/gpt-6.3-astra", ["low", "medium", "high", "xhigh", "max", "ultra"]),
        ("anthropic", "claude-sonnet-5", ["low", "medium", "high"]),
    ],
)
def test_effort_options_follow_the_model(provider: str, model: str, expected: list[str]) -> None:
    assert reasoning_effort_options(provider, model) == expected


def test_new_levels_survive_normalization() -> None:
    for level in ("xhigh", "max", "ultra"):
        assert normalize_reasoning_effort(level, allow_none=False) == level
    # Persistent is not offered; a stored value falls back to the default.
    assert normalize_reasoning_effort("persistent", allow_none=False) == "medium"
    assert normalize_reasoning_effort("nonsense", allow_none=False) == "medium"


def test_levels_map_to_api_efforts() -> None:
    assert effective_reasoning_effort(effort="max", model_id="gpt-6.3-astra") == "max"
    assert effective_reasoning_effort(effort="xhigh", model_id="gpt-6.2-sol") == "xhigh"
    # The API has no ``ultra``; it runs at the model's top effort.
    assert effective_reasoning_effort(effort="ultra", model_id="gpt-6.3-astra") == "max"
    assert effective_reasoning_effort(effort="max", fast=True, model_id="gpt-6.3-astra") == "low"


def test_an_effort_the_model_lacks_falls_back_to_its_highest() -> None:
    assert clamp_effort_to_model("openai", "gpt-5.5", "ultra") == "high"
    assert clamp_effort_to_model("openai", "gpt-5.6-sol", "ultra") == "max"
    assert clamp_effort_to_model("openai", "gpt-6.2-sol", "medium") == "medium"
