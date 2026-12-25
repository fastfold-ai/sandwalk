"""Coding vs science work profile."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agent.system_prompt.text_blocks import identity_text, synthesis_text
from agent_server.app import create_app


def test_default_identity_is_general_and_not_bio() -> None:
    text = identity_text("full", "coding")
    assert "whatever the user asks" in text
    assert "life sciences" not in text
    assert "scientific research agent" not in text
    assert "coding agent" not in text
    assert "repository" in text


def test_science_identity_stays_general() -> None:
    text = identity_text("full", "science")
    assert "whatever the user asks" in text
    assert "life sciences" not in text
    assert "Working in a repository" not in text


def test_compact_and_bare_identity_are_not_bio() -> None:
    assert "scientific research agent" not in identity_text("compact")
    assert "scientific research agent" not in identity_text("bare")


def test_default_synthesis_does_not_force_biology() -> None:
    text = synthesis_text()
    assert "IC50" not in text
    assert "biological" not in text
    science = synthesis_text(work_profile="science")
    assert "IC50" in science


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("SANDWALK_CODING_FEATURES", "1")
    app = create_app(store_path=tmp_path / "agent.db", allowed_hosts=["testserver"])
    with TestClient(app) as test_client:
        yield test_client


def test_runtime_settings_round_trip_work_profile(client: TestClient) -> None:
    current = client.get("/v1/settings/runtime").json()
    assert current["workProfile"] in {"science", "coding"}
    updated = client.patch("/v1/settings/runtime", json={"workProfile": "coding"}).json()
    assert updated["workProfile"] == "coding"
    restored = client.patch("/v1/settings/runtime", json={"workProfile": "science"}).json()
    assert restored["workProfile"] == "science"
