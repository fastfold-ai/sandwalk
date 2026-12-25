"""Continue a chat on another machine: pack it here, unpack it there."""

from __future__ import annotations

import re
import subprocess
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from agent_server import continue_on
from agent_server.app import create_app
from agent_server.routes import continue_on as continue_routes
from agent_server.routes import repositories as repository_routes

REAL_ASYNC_CLIENT = httpx.AsyncClient
GIT_ENV = ["-c", "user.name=Test", "-c", "user.email=test@example.com"]


def git(cwd: Path, *args: str) -> str:
    proc = subprocess.run(
        ["git", *GIT_ENV, *args], cwd=cwd, capture_output=True, text=True, check=True
    )
    return proc.stdout.strip()


@pytest.fixture
def origin(tmp_path: Path) -> Path:
    """A bare repository standing in for GitHub, with one pushed commit."""
    bare = tmp_path / "origin" / "app.git"
    bare.mkdir(parents=True)
    git(bare, "init", "--bare", "--initial-branch=main")
    seed = tmp_path / "seed"
    git(tmp_path, "clone", str(bare), str(seed))
    (seed / "README.md").write_text("hello\n")
    (seed / ".gitignore").write_text(".env\n")
    git(seed, "add", "-A")
    git(seed, "commit", "-m", "first")
    git(seed, "push", "origin", "HEAD:main")
    return bare


@pytest.fixture
def laptop_repo(tmp_path: Path, origin: Path) -> Path:
    """The checkout on the source machine, with work that is not on origin."""
    repo = tmp_path / "laptop" / "app"
    repo.parent.mkdir()
    git(repo.parent, "clone", str(origin), str(repo))
    (repo / "feature.py").write_text("print('committed, not pushed')\n")
    git(repo, "add", "-A")
    git(repo, "commit", "-m", "local only")
    (repo / "README.md").write_text("hello\nedited, not committed\n")
    (repo / "notes.txt").write_text("new file\n")
    (repo / ".env").write_text("SECRET=1\n")
    return repo


@pytest.fixture
def machines(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[tuple[TestClient, TestClient]]:
    """Two servers: the laptop and the machine reached over SSH."""
    monkeypatch.setenv("SANDWALK_CODING_FEATURES", "1")
    # The receiving machine clones into ~/Projects.
    monkeypatch.setenv("HOME", str(tmp_path / "remote-home"))
    (tmp_path / "remote-home").mkdir()
    # Tests clone from a folder, not a network URL.
    monkeypatch.setattr(repository_routes, "_GIT_URL", re.compile(r"^\S+$"))
    hosts = ["testserver", "127.0.0.1"]
    # Each server keeps its databases in its own folder.
    (tmp_path / "laptop-server").mkdir()
    (tmp_path / "remote-server").mkdir()
    laptop = create_app(store_path=tmp_path / "laptop-server" / "agent.db", allowed_hosts=hosts)
    remote = create_app(store_path=tmp_path / "remote-server" / "agent.db", allowed_hosts=hosts)

    def tunnel(**kwargs: Any) -> httpx.AsyncClient:
        return REAL_ASYNC_CLIENT(transport=httpx.ASGITransport(app=remote), **kwargs)

    monkeypatch.setattr(continue_routes.httpx, "AsyncClient", tunnel)
    with TestClient(laptop) as laptop_client, TestClient(remote) as remote_client:
        yield laptop_client, remote_client


def _chat(client: TestClient, folder: Path | None) -> str:
    body: dict[str, Any] = {"title": "Fix the parser"}
    if folder:
        body["workspacePath"] = str(folder)
    session_id = client.post("/v1/sessions", json=body).json()["id"]
    store = client.app.state.store  # type: ignore[attr-defined]
    store.add_message(session_id=session_id, role="user", content="Fix the parser")
    store.add_message(session_id=session_id, role="assistant", content="Done.")
    return str(session_id)


def test_chat_and_unpushed_work_arrive_on_the_other_machine(
    machines: tuple[TestClient, TestClient], laptop_repo: Path, tmp_path: Path
) -> None:
    laptop, remote = machines
    session_id = _chat(laptop, laptop_repo)

    response = laptop.post(
        f"/v1/sessions/{session_id}/continue/remote",
        json={"baseUrl": "http://127.0.0.1:9", "apiKey": "k"},
    )
    assert response.status_code == 200, response.text
    result = response.json()

    clone = tmp_path / "remote-home" / "Projects" / "app"
    assert Path(result["repositoryPath"]).resolve() == clone.resolve()
    # Pushed history is cloned; the rest arrives as uncommitted changes.
    assert git(clone, "rev-parse", "HEAD") == git(laptop_repo, "rev-parse", "origin/main")
    assert git(clone, "branch", "--show-current") == "main"
    assert (clone / "feature.py").read_text() == "print('committed, not pushed')\n"
    assert (clone / "README.md").read_text() == "hello\nedited, not committed\n"
    assert (clone / "notes.txt").read_text() == "new file\n"
    # Git-ignored files never leave the laptop.
    assert not (clone / ".env").exists()
    assert any("1 commit not pushed yet" in note for note in result["notes"])

    moved = result["session"]
    assert moved["title"] == "Fix the parser"
    assert Path(moved["workspacePath"]).resolve() == clone.resolve()
    messages = remote.get(f"/v1/sessions/{moved['id']}/messages").json()["data"]
    assert [(m["role"], m["content"]) for m in messages] == [
        ("user", "Fix the parser"),
        ("assistant", "Done."),
    ]
    # The chat on the laptop is untouched.
    assert laptop.get(f"/v1/sessions/{session_id}").status_code == 200
    assert git(laptop_repo, "status", "--porcelain") != ""


def test_a_checkout_with_its_own_work_is_left_alone(
    machines: tuple[TestClient, TestClient], laptop_repo: Path, origin: Path, tmp_path: Path
) -> None:
    laptop, _remote = machines
    existing = tmp_path / "remote-home" / "Projects" / "app"
    existing.parent.mkdir(parents=True)
    git(existing.parent, "clone", str(origin), str(existing))
    (existing / "README.md").write_text("work in progress on the remote\n")

    session_id = _chat(laptop, laptop_repo)
    result = laptop.post(
        f"/v1/sessions/{session_id}/continue/remote",
        json={"baseUrl": "http://127.0.0.1:9"},
    ).json()

    assert (existing / "README.md").read_text() == "work in progress on the remote\n"
    assert not (existing / "feature.py").exists()
    assert any("has its own work" in note for note in result["notes"])
    assert Path(result["session"]["workspacePath"]).resolve() == existing.resolve()


def test_a_chat_without_a_repository_moves_the_conversation_only(
    machines: tuple[TestClient, TestClient], tmp_path: Path
) -> None:
    laptop, remote = machines
    folder = tmp_path / "plain"
    folder.mkdir()
    session_id = _chat(laptop, folder)

    result = laptop.post(
        f"/v1/sessions/{session_id}/continue/remote",
        json={"baseUrl": "http://127.0.0.1:9"},
    ).json()

    assert result["repositoryPath"] is None
    assert any("not a git repository" in note for note in result["notes"])
    messages = remote.get(f"/v1/sessions/{result['session']['id']}/messages").json()["data"]
    assert len(messages) == 2


def test_a_branch_that_was_never_pushed_says_so(tmp_path: Path) -> None:
    repo = tmp_path / "fresh"
    repo.mkdir()
    git(repo, "init", "--initial-branch=main")
    git(repo, "remote", "add", "origin", "https://example.com/org/fresh.git")
    (repo / "a.txt").write_text("a\n")
    git(repo, "add", "-A")
    git(repo, "commit", "-m", "first")

    repository, notes = continue_on.describe_repository(str(repo))

    assert repository is None
    assert "Push the branch once" in notes[0]


def test_only_an_ssh_tunnel_on_this_machine_is_accepted(
    machines: tuple[TestClient, TestClient], laptop_repo: Path
) -> None:
    laptop, _remote = machines
    session_id = _chat(laptop, laptop_repo)

    response = laptop.post(
        f"/v1/sessions/{session_id}/continue/remote",
        json={"baseUrl": "https://example.com"},
    )

    assert response.status_code == 400
    assert "over SSH first" in response.json()["detail"]


def test_an_older_server_is_reported_plainly(
    machines: tuple[TestClient, TestClient],
    laptop_repo: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    laptop, _remote = machines
    session_id = _chat(laptop, laptop_repo)

    def old_server(**kwargs: Any) -> httpx.AsyncClient:
        transport = httpx.MockTransport(lambda request: httpx.Response(404))
        return REAL_ASYNC_CLIENT(transport=transport, **kwargs)

    monkeypatch.setattr(continue_routes.httpx, "AsyncClient", old_server)

    response = laptop.post(
        f"/v1/sessions/{session_id}/continue/remote",
        json={"baseUrl": "http://127.0.0.1:9"},
    )

    assert response.status_code == 502
    assert "cannot receive chats" in response.json()["detail"]
