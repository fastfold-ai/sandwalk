"""Changes panel scopes: staged, unstaged, all changes, last turn, commits."""

from __future__ import annotations

import subprocess
from pathlib import Path

from agent_server.git_service.checkpoints import (
    capture_checkpoint,
    commits_diff,
    diff_scope,
    list_commits,
)


def git(cwd: Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-c", "user.name=T", "-c", "user.email=t@example.com", *args],
        cwd=cwd,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()


def repo(tmp_path: Path) -> Path:
    root = tmp_path / "repo"
    root.mkdir()
    git(root, "init", "--initial-branch=main")
    (root / "a.txt").write_text("one\n")
    git(root, "add", "-A")
    git(root, "commit", "-m", "base")
    git(root, "switch", "-c", "feature")
    return root


def test_staged_and_unstaged_are_separate(tmp_path: Path) -> None:
    root = repo(tmp_path)
    (root / "a.txt").write_text("one\nstaged\n")
    git(root, "add", "a.txt")
    (root / "a.txt").write_text("one\nstaged\nunstaged\n")
    (root / "new.txt").write_text("new\n")

    staged = diff_scope(str(root), scope="staged")
    unstaged = diff_scope(str(root), scope="unstaged")

    assert "+staged" in staged and "+unstaged" not in staged
    assert "+unstaged" in unstaged and "+staged" not in unstaged
    assert "new.txt" in unstaged


def test_all_changes_covers_commits_edits_and_new_files(tmp_path: Path) -> None:
    root = repo(tmp_path)
    (root / "b.txt").write_text("committed\n")
    git(root, "add", "-A")
    git(root, "commit", "-m", "add b")
    (root / "a.txt").write_text("one\nedited\n")
    (root / "c.txt").write_text("untracked\n")

    text = diff_scope(str(root), scope="all", base_branch="main")

    assert "b.txt" in text and "+edited" in text and "c.txt" in text


def test_commits_list_and_combined_diff(tmp_path: Path) -> None:
    root = repo(tmp_path)
    (root / "a.txt").write_text("one\ntwo\n")
    git(root, "commit", "-am", "second line")
    (root / "b.txt").write_text("b\n")
    git(root, "add", "-A")
    git(root, "commit", "-m", "add b")

    commits = list_commits(str(root), base_branch="main")

    assert [commit["subject"] for commit in commits] == ["add b", "second line"]
    assert commits[1]["added"] == 1 and commits[1]["removed"] == 0
    only_first = commits_diff(str(root), [commits[1]["sha"]])
    assert "+two" in only_first and "b.txt" not in only_first
    both = commits_diff(str(root), [commit["sha"] for commit in commits])
    assert "+two" in both and "b.txt" in both
    # Anything that is not a commit id is ignored, never passed to git.
    assert commits_diff(str(root), ["--output=/tmp/x"]) == ""


def test_all_commits_from_the_root_are_one_diff_per_file(tmp_path: Path) -> None:
    root = tmp_path / "repo"
    root.mkdir()
    git(root, "init", "--initial-branch=main")
    (root / "a.txt").write_text("one\n")
    git(root, "add", "-A")
    git(root, "commit", "-m", "root")
    (root / "a.txt").write_text("one\ntwo\n")
    (root / "b.txt").write_text("b\n")
    git(root, "add", "-A")
    git(root, "commit", "-m", "second")

    commits = list_commits(str(root), base_branch="main")
    text = commits_diff(str(root), [commit["sha"] for commit in commits])
    headers = [line for line in text.splitlines() if line.startswith("diff --git ")]

    # The root commit has no parent. The combined view still lists each file once.
    assert headers == ["diff --git a/a.txt b/a.txt", "diff --git a/b.txt b/b.txt"]
    assert "+two" in text and "b.txt" in text


def test_commits_picked_with_a_gap_leave_out_the_one_between(tmp_path: Path) -> None:
    root = repo(tmp_path)
    for name in ("one", "two", "three"):
        (root / f"{name}.txt").write_text(f"{name}\n")
        git(root, "add", "-A")
        git(root, "commit", "-m", name)

    commits = list_commits(str(root), base_branch="main")
    text = commits_diff(str(root), [commits[0]["sha"], commits[2]["sha"]])

    assert "one.txt" in text and "three.txt" in text
    assert "two.txt" not in text


def test_last_turn_uses_the_newest_checkpoint(tmp_path: Path) -> None:
    root = repo(tmp_path)
    capture_checkpoint(str(root), session_id="s1", run_id="run-1")
    (root / "a.txt").write_text("one\nfrom the agent\n")
    capture_checkpoint(str(root), session_id="s1", run_id="run-2")

    text = diff_scope(str(root), scope="latest-turn", session_id="s1")

    assert "+from the agent" in text
    assert diff_scope(str(root), scope="latest-turn", session_id="other") == ""


def test_a_branch_with_no_commits_of_its_own_lists_recent_history(tmp_path: Path) -> None:
    root = repo(tmp_path)
    git(root, "switch", "main")

    commits = list_commits(str(root), base_branch="main")

    assert [commit["subject"] for commit in commits] == ["base"]
