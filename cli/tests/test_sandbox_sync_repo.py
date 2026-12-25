"""Sandbox sync when the chat's workspace is a real git repository.

The default workspace is a private folder made for one chat, so a blunt
"copy everything both ways" was safe there. A repository is the user's own
code: ignored secrets must not be uploaded, dependency folders must not be
copied back, and edits made locally during a run must survive the pull.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

from agent.sandbox_sync import (
    iter_local_files,
    pull_tree,
    push_changed,
    push_paths,
    push_tree,
)
from tests.test_sandbox_sync import FakeBackend


def _git(path: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=path, check=True, capture_output=True)


def _repo(path: Path) -> Path:
    path.mkdir(parents=True, exist_ok=True)
    _git(path, "init", "-b", "main")
    _git(path, "config", "user.email", "dev@example.com")
    _git(path, "config", "user.name", "Dev")
    (path / ".gitignore").write_text(".env\ndist/\n*.log\n", encoding="utf-8")
    (path / "app.py").write_text("print('v1')\n", encoding="utf-8")
    _git(path, "add", ".")
    _git(path, "commit", "-m", "init")
    return path


def test_push_skips_files_git_ignores(tmp_path: Path) -> None:
    repo = _repo(tmp_path / "repo")
    (repo / ".env").write_text("API_KEY=secret\n", encoding="utf-8")
    (repo / "dist").mkdir()
    (repo / "dist" / "bundle.js").write_text("built", encoding="utf-8")
    (repo / "debug.log").write_text("noise", encoding="utf-8")
    # New work that is not committed yet still has to reach the sandbox.
    (repo / "new_module.py").write_text("x = 1\n", encoding="utf-8")

    backend = FakeBackend()
    push_tree(backend, repo)

    uploaded = set(backend.files)
    assert "/workspace/app.py" in uploaded
    assert "/workspace/new_module.py" in uploaded
    assert "/workspace/.gitignore" in uploaded
    assert "/workspace/.env" not in uploaded
    assert "/workspace/dist/bundle.js" not in uploaded
    assert "/workspace/debug.log" not in uploaded
    assert not any(path.startswith("/workspace/.git/") for path in uploaded)


def test_push_paths_skips_an_ignored_file(tmp_path: Path) -> None:
    repo = _repo(tmp_path / "repo")
    (repo / ".env").write_text("API_KEY=secret\n", encoding="utf-8")

    backend = FakeBackend()
    assert push_paths(backend, repo, [".env", "app.py"]) == 1
    assert set(backend.files) == {"/workspace/app.py"}


def test_a_folder_that_is_not_a_repository_still_uploads_everything(
    tmp_path: Path,
) -> None:
    folder = tmp_path / "chat"
    folder.mkdir()
    (folder / ".env").write_text("A=1\n", encoding="utf-8")
    (folder / "notes.txt").write_text("hi", encoding="utf-8")
    assert sorted(path.name for path in iter_local_files(folder)) == [".env", "notes.txt"]


def test_pull_leaves_dependency_and_ignored_files_in_the_sandbox(
    tmp_path: Path,
) -> None:
    repo = _repo(tmp_path / "repo")
    backend = FakeBackend()
    push_tree(backend, repo)
    # What a run leaves behind: installs, caches, build output, and one real change.
    backend.files["/workspace/node_modules/left-pad/index.js"] = b"dep"
    backend.files["/workspace/.venv/bin/python"] = b"venv"
    backend.files["/workspace/pkg/__pycache__/m.pyc"] = b"cache"
    backend.files["/workspace/dist/bundle.js"] = b"built"
    backend.files["/workspace/feature.py"] = b"y = 2\n"

    pull_tree(backend, repo)

    assert (repo / "feature.py").read_text(encoding="utf-8") == "y = 2\n"
    assert not (repo / "node_modules").exists()
    assert not (repo / ".venv").exists()
    assert not (repo / "pkg").exists()
    assert not (repo / "dist").exists()


def test_pull_keeps_a_local_edit_the_sandbox_did_not_touch(tmp_path: Path) -> None:
    repo = _repo(tmp_path / "repo")
    backend = FakeBackend()
    manifest: dict[str, str] = {}
    push_tree(backend, repo, manifest=manifest)

    # While the run is going, the user edits a file in their editor and the
    # sandbox changes a different one.
    (repo / "app.py").write_text("print('edited by hand')\n", encoding="utf-8")
    backend.files["/workspace/feature.py"] = b"y = 2\n"

    pull_tree(backend, repo, manifest=manifest)

    assert (repo / "app.py").read_text(encoding="utf-8") == "print('edited by hand')\n"
    assert (repo / "feature.py").read_text(encoding="utf-8") == "y = 2\n"


def test_pull_brings_back_a_file_the_sandbox_changed(tmp_path: Path) -> None:
    repo = _repo(tmp_path / "repo")
    backend = FakeBackend()
    manifest: dict[str, str] = {}
    push_tree(backend, repo, manifest=manifest)
    backend.files["/workspace/app.py"] = b"print('v2 from sandbox')\n"

    assert pull_tree(backend, repo, manifest=manifest) == 1
    assert (repo / "app.py").read_text(encoding="utf-8") == "print('v2 from sandbox')\n"
    # A second pull with nothing new in the sandbox writes nothing.
    assert pull_tree(backend, repo, manifest=manifest) == 0


def test_pull_does_not_rewrite_identical_files(tmp_path: Path) -> None:
    repo = _repo(tmp_path / "repo")
    backend = FakeBackend()
    push_tree(backend, repo)
    before = (repo / "app.py").stat().st_mtime_ns

    assert pull_tree(backend, repo) == 0
    assert (repo / "app.py").stat().st_mtime_ns == before


def test_no_scaffold_folders_are_created_inside_a_repository(tmp_path: Path) -> None:
    from agent.runner.deepagents_build import create_workspace_folders
    from agent_server.service import prepare_workspace_dir

    repo = _repo(tmp_path / "repo")
    before = sorted(path.name for path in repo.iterdir())
    create_workspace_folders(str(repo))
    prepare_workspace_dir(repo)
    assert sorted(path.name for path in repo.iterdir()) == before

    chat = tmp_path / "chat"
    chat.mkdir()
    create_workspace_folders(str(chat))
    prepare_workspace_dir(chat)
    assert {path.name for path in chat.iterdir()} == {
        "artifacts",
        "outputs",
        "plans",
        "uploads",
    }


def test_the_prompt_tells_the_model_the_sandbox_copy_has_no_git(tmp_path: Path) -> None:
    from agent.system_prompt.workspace_section import build_workspace_section

    repo = _repo(tmp_path / "repo")
    in_sandbox = build_workspace_section(str(repo), "modal")
    assert "git repository" in in_sandbox
    assert "never inside Modal" in in_sandbox
    # Not said when nothing is different: on the host, or outside a repository.
    assert "never inside Modal" not in build_workspace_section(str(repo), "builtin")
    assert "never inside Modal" not in build_workspace_section(str(tmp_path), "modal")


def test_a_run_makes_outputs_only_outside_a_repository(tmp_path: Path) -> None:
    from agent_server.service.agent_runner import session_output_dir

    scratch = tmp_path / "scratch"
    scratch.mkdir()
    assert session_output_dir(str(scratch)) == scratch.resolve() / "outputs"
    assert (scratch / "outputs").is_dir()

    repo = tmp_path / "repo"
    (repo / ".git").mkdir(parents=True)
    assert session_output_dir(str(repo)) == repo.resolve() / "outputs"
    assert not (repo / "outputs").exists()


def test_edits_made_locally_between_turns_reach_a_running_sandbox(tmp_path: Path) -> None:
    repo = _repo(tmp_path / "repo")
    backend = FakeBackend()
    manifest: dict[str, str] = {}
    push_tree(backend, repo, manifest=manifest)
    sent_before = dict(backend.files)

    # Between two turns the user edits a file, adds one, and drops a secret.
    (repo / "app.py").write_text("print('v2')\n", encoding="utf-8")
    (repo / "extra.py").write_text("y = 2\n", encoding="utf-8")
    (repo / ".env").write_text("API_KEY=secret\n", encoding="utf-8")

    assert push_changed(backend, repo, manifest=manifest) == 2
    assert backend.files["/workspace/app.py"] == b"print('v2')\n"
    assert backend.files["/workspace/extra.py"] == b"y = 2\n"
    assert "/workspace/.env" not in backend.files
    assert backend.files["/workspace/.gitignore"] == sent_before["/workspace/.gitignore"]

    # Nothing changed since: nothing is sent, and a pull sees no sandbox edits.
    assert push_changed(backend, repo, manifest=manifest) == 0
    assert pull_tree(backend, repo, manifest=manifest) == 0
