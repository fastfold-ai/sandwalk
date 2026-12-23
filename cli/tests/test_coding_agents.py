"""Coding-agent drivers, git helpers, and flag-gated routes."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agent.coding_agents.base import DriverSession
from agent.coding_agents.fake import FakeDriver
from agent.coding_agents.flag import coding_features_enabled
from agent_server.app import create_app
from agent_server.git_service.checkpoints import capture_checkpoint, diff_scope
from agent_server.git_service.repo import GitRepo
from agent_server.git_service.worktrees import create_worktree


def _init_repo(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)
    subprocess.run(["git", "init"], cwd=path, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "dev@example.com"], cwd=path, check=True)
    subprocess.run(["git", "config", "user.name", "Dev"], cwd=path, check=True)
    (path / "README.md").write_text("# demo\n", encoding="utf-8")
    subprocess.run(["git", "add", "README.md"], cwd=path, check=True)
    subprocess.run(["git", "commit", "-m", "init"], cwd=path, check=True, capture_output=True)


def test_flag_defaults_off(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SANDWALK_CODING_FEATURES", raising=False)
    assert coding_features_enabled() is False
    monkeypatch.setenv("SANDWALK_CODING_FEATURES", "1")
    assert coding_features_enabled() is True


def test_fake_driver_replays_turn() -> None:
    import asyncio

    async def _run() -> list[str | None]:
        driver = FakeDriver("codex_turn.jsonl")
        handle = DriverSession(session_id="s1", driver="fake", cwd=".")
        await driver.start(handle)
        items = [item async for item in driver.send_turn(handle, "hello")]
        return [getattr(item, "kind", None) for item in items]

    kinds = asyncio.run(_run())
    assert "command" in kinds
    assert "file_change" in kinds
    assert "message" in kinds


def test_git_status_commit_and_diff(tmp_path: Path) -> None:
    repo_dir = tmp_path / "repo"
    _init_repo(repo_dir)
    (repo_dir / "README.md").write_text("# demo\nchange\n", encoding="utf-8")
    repo = GitRepo(repo_dir)
    status = repo.status()
    assert status.dirty is True
    diff = diff_scope(str(repo_dir), scope="uncommitted")
    assert "change" in diff
    sha = repo.commit("update readme")
    assert len(sha) == 40
    assert repo.status().dirty is False


def test_checkpoint_and_worktree(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    repo_dir = tmp_path / "repo"
    _init_repo(repo_dir)
    (repo_dir / "README.md").write_text("# demo\ncheckpoint\n", encoding="utf-8")
    commit = capture_checkpoint(str(repo_dir), session_id="sess", run_id="run1")
    assert commit
    text = diff_scope(str(repo_dir), scope="turn", session_id="sess", run_id="run1")
    assert "checkpoint" in text
    monkeypatch.setattr(
        "agent_server.git_service.worktrees.WORKTREES_ROOT", tmp_path / "worktrees"
    )
    dest, branch = create_worktree(str(repo_dir), session_id="sess")
    assert dest.is_dir()
    assert branch.startswith("sandwalk/")
    assert (dest / "README.md").is_file()


def test_coding_routes_hidden_when_flag_off(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SANDWALK_CODING_FEATURES", raising=False)
    app = create_app(store_path=tmp_path / "agent.db", allowed_hosts=["testserver"])
    with TestClient(app) as client:
        health = client.get("/v1/health").json()
        assert health["capabilities"]["codingFeatures"] is False
        assert client.get("/v1/coding-agents").json()["enabled"] is False
        sid = client.post("/v1/sessions", json={"title": "Chat"}).json()["id"]
        hidden = client.get(f"/v1/sessions/{sid}/git/status")
        assert hidden.status_code == 404


def test_coding_routes_bind_fake_driver(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SANDWALK_CODING_FEATURES", "1")
    repo_dir = tmp_path / "repo"
    _init_repo(repo_dir)
    app = create_app(store_path=tmp_path / "agent.db", allowed_hosts=["testserver"])
    with TestClient(app) as client:
        assert client.get("/v1/health").json()["capabilities"]["codingFeatures"] is True
        sid = client.post(
            "/v1/sessions",
            json={"title": "Code", "workspacePath": str(repo_dir)},
        ).json()["id"]
        bound = client.post(
            f"/v1/sessions/{sid}/coding",
            json={"driver": "fake", "runtimeMode": "full-access"},
        )
        assert bound.status_code == 200
        assert bound.json()["driver"] == "fake"
        status = client.get(f"/v1/sessions/{sid}/git/status")
        assert status.status_code == 200
        assert status.json()["branch"]
        sent = client.post(f"/v1/sessions/{sid}/messages", json={"content": "do the work"})
        assert sent.status_code == 202
        # The fake driver finishes quickly on the app loop.
        for _ in range(50):
            session = client.get(f"/v1/sessions/{sid}").json()
            if session["status"] in {"idle", "error"}:
                break
        messages = client.get(f"/v1/sessions/{sid}/messages").json()
        texts = [row["content"] for row in messages["data"]]
        assert any("README" in text for text in texts)
