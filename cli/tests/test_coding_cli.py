"""CLI coverage for coding profile, git, and the feature flag."""

from __future__ import annotations

import subprocess
from pathlib import Path
from unittest.mock import patch

from typer.testing import CliRunner

from agent.config import Config
from cli import app

runner = CliRunner()


def test_coding_profile_show_and_set() -> None:
    cfg = Config(data={})
    with patch("agent.config.Config.load", return_value=cfg), patch.object(cfg, "save"):
        shown = runner.invoke(app, ["coding", "profile"])
        assert shown.exit_code == 0
        assert "coding" in shown.stdout
        updated = runner.invoke(app, ["coding", "profile", "science"])
        assert updated.exit_code == 0
        assert cfg.get("agent.work_profile") == "science"
        bad = runner.invoke(app, ["coding", "profile", "bio"])
        assert bad.exit_code == 2


def test_config_set_work_profile_rejects_unknown() -> None:
    cfg = Config(data={})
    with patch("agent.config.Config.load", return_value=cfg), patch.object(cfg, "save") as save:
        result = runner.invoke(app, ["config", "set", "agent.work_profile", "bio"])
    assert result.exit_code == 2
    assert "Invalid agent.work_profile" in result.stdout
    save.assert_not_called()


def test_git_status_needs_the_coding_flag(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv("SANDWALK_CODING_FEATURES", raising=False)
    result = runner.invoke(app, ["coding", "git", "status", "--path", str(tmp_path)])
    assert result.exit_code == 2
    assert "Coding features are off" in result.stdout


def test_git_status_reads_a_checkout(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("SANDWALK_CODING_FEATURES", "1")
    subprocess.run(
        ["git", "init", "--initial-branch=main"], cwd=tmp_path, check=True, capture_output=True
    )
    (tmp_path / "README.md").write_text("hello\n")
    subprocess.run(["git", "add", "-A"], cwd=tmp_path, check=True, capture_output=True)
    subprocess.run(
        [
            "git",
            "-c",
            "user.name=Test",
            "-c",
            "user.email=test@example.com",
            "commit",
            "-m",
            "first",
        ],
        cwd=tmp_path,
        check=True,
        capture_output=True,
    )
    result = runner.invoke(app, ["coding", "git", "status", "--path", str(tmp_path)])
    assert result.exit_code == 0
    assert "branch = main" in result.stdout
