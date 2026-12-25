"""Repositories: register folders, list branches, switch branch."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agent_server.app import create_app


def _git(path: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=path, check=True, capture_output=True)


def _init_repo(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)
    _git(path, "init", "-b", "main")
    _git(path, "config", "user.email", "dev@example.com")
    _git(path, "config", "user.name", "Dev")
    (path / "README.md").write_text("# demo\n", encoding="utf-8")
    _git(path, "add", "README.md")
    _git(path, "commit", "-m", "init")


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("SANDWALK_CODING_FEATURES", "1")
    app = create_app(store_path=tmp_path / "agent.db", allowed_hosts=["testserver"])
    with TestClient(app) as test_client:
        yield test_client


def test_repository_routes_hidden_when_flag_off(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("SANDWALK_CODING_FEATURES", raising=False)
    app = create_app(store_path=tmp_path / "agent.db", allowed_hosts=["testserver"])
    with TestClient(app) as test_client:
        assert test_client.get("/v1/repositories").status_code == 404
        added = test_client.post("/v1/repositories", json={"path": str(tmp_path)})
        assert added.status_code == 404


def test_add_list_and_remove_repository(client: TestClient, tmp_path: Path) -> None:
    repo_dir = tmp_path / "demo"
    _init_repo(repo_dir)

    added = client.post("/v1/repositories", json={"path": str(repo_dir)})
    assert added.status_code == 201
    body = added.json()
    assert body["name"] == "demo"
    assert body["isGit"] is True
    assert body["branch"] == "main"
    assert body["exists"] is True

    # Adding the same folder again only refreshes it; no duplicate row.
    again = client.post("/v1/repositories", json={"path": str(repo_dir)})
    assert again.json()["id"] == body["id"]
    listed = client.get("/v1/repositories").json()["data"]
    assert [row["id"] for row in listed] == [body["id"]]

    assert client.delete(f"/v1/repositories/{body['id']}").json() == {"removed": True}
    assert client.get("/v1/repositories").json()["data"] == []
    assert client.delete(f"/v1/repositories/{body['id']}").status_code == 404
    # Forgetting a repository leaves the folder alone.
    assert (repo_dir / "README.md").is_file()


def test_subfolder_registers_the_checkout_root(client: TestClient, tmp_path: Path) -> None:
    repo_dir = tmp_path / "demo"
    _init_repo(repo_dir)
    nested = repo_dir / "src" / "pkg"
    nested.mkdir(parents=True)

    added = client.post("/v1/repositories", json={"path": str(nested)}).json()
    assert Path(added["path"]) == repo_dir.resolve()


def test_plain_folder_is_allowed_and_reports_no_git(client: TestClient, tmp_path: Path) -> None:
    folder = tmp_path / "notes"
    folder.mkdir()

    added = client.post("/v1/repositories", json={"path": str(folder)}).json()
    assert added["isGit"] is False
    assert added["branch"] is None
    branches = client.get(f"/v1/repositories/{added['id']}/branches").json()
    assert branches == {"isGit": False, "current": None, "dirty": False, "branches": []}
    switched = client.post(
        f"/v1/repositories/{added['id']}/branch", json={"name": "main"}
    )
    assert switched.status_code == 400


def test_missing_folder_is_rejected(client: TestClient, tmp_path: Path) -> None:
    missing = client.post("/v1/repositories", json={"path": str(tmp_path / "nope")})
    assert missing.status_code == 400
    assert client.post("/v1/repositories", json={"path": "  "}).status_code == 400


def test_recently_used_repository_sorts_first(client: TestClient, tmp_path: Path) -> None:
    first = tmp_path / "first"
    second = tmp_path / "second"
    _init_repo(first)
    _init_repo(second)
    first_id = client.post("/v1/repositories", json={"path": str(first)}).json()["id"]
    second_id = client.post("/v1/repositories", json={"path": str(second)}).json()["id"]
    assert [row["id"] for row in client.get("/v1/repositories").json()["data"]] == [
        second_id,
        first_id,
    ]
    client.post("/v1/repositories", json={"path": str(first)})
    assert client.get("/v1/repositories").json()["data"][0]["id"] == first_id


def test_branches_list_switch_and_create(client: TestClient, tmp_path: Path) -> None:
    repo_dir = tmp_path / "demo"
    _init_repo(repo_dir)
    _git(repo_dir, "branch", "feature")
    repo_id = client.post("/v1/repositories", json={"path": str(repo_dir)}).json()["id"]

    branches = client.get(f"/v1/repositories/{repo_id}/branches").json()
    assert branches["current"] == "main"
    assert branches["branches"][0] == "main"
    assert set(branches["branches"]) == {"main", "feature"}
    assert branches["dirty"] is False

    switched = client.post(f"/v1/repositories/{repo_id}/branch", json={"name": "feature"})
    assert switched.status_code == 200
    assert switched.json()["current"] == "feature"
    assert client.get("/v1/repositories").json()["data"][0]["branch"] == "feature"

    created = client.post(
        f"/v1/repositories/{repo_id}/branch", json={"name": "topic", "create": True}
    )
    assert created.json()["current"] == "topic"
    assert "topic" in created.json()["branches"]

    unknown = client.post(f"/v1/repositories/{repo_id}/branch", json={"name": "nope"})
    assert unknown.status_code == 409
    assert client.post(f"/v1/repositories/{repo_id}/branch", json={"name": " "}).status_code == 400


def test_switch_refuses_to_overwrite_local_changes(client: TestClient, tmp_path: Path) -> None:
    repo_dir = tmp_path / "demo"
    _init_repo(repo_dir)
    _git(repo_dir, "switch", "-c", "feature")
    (repo_dir / "README.md").write_text("# feature\n", encoding="utf-8")
    _git(repo_dir, "commit", "-am", "feature change")
    _git(repo_dir, "switch", "main")
    (repo_dir / "README.md").write_text("# local edit\n", encoding="utf-8")
    repo_id = client.post("/v1/repositories", json={"path": str(repo_dir)}).json()["id"]

    assert client.get(f"/v1/repositories/{repo_id}/branches").json()["dirty"] is True
    blocked = client.post(f"/v1/repositories/{repo_id}/branch", json={"name": "feature"})
    assert blocked.status_code == 409
    # The edit is still there and the branch did not move.
    assert (repo_dir / "README.md").read_text(encoding="utf-8") == "# local edit\n"
    assert client.get(f"/v1/repositories/{repo_id}/branches").json()["current"] == "main"


def test_removed_folder_is_reported_not_hidden(client: TestClient, tmp_path: Path) -> None:
    repo_dir = tmp_path / "demo"
    _init_repo(repo_dir)
    repo_id = client.post("/v1/repositories", json={"path": str(repo_dir)}).json()["id"]
    import shutil

    shutil.rmtree(repo_dir)
    listed = client.get("/v1/repositories").json()["data"]
    assert listed[0]["exists"] is False
    assert client.get(f"/v1/repositories/{repo_id}/branches").status_code == 409


def test_chat_created_in_a_repository_reports_its_branch(
    client: TestClient, tmp_path: Path
) -> None:
    repo_dir = tmp_path / "demo"
    _init_repo(repo_dir)
    repo = client.post("/v1/repositories", json={"path": str(repo_dir)}).json()
    session = client.post(
        "/v1/sessions", json={"title": "Code", "workspacePath": repo["path"]}
    ).json()
    assert Path(session["workspacePath"]) == repo_dir.resolve()
    status = client.get(f"/v1/sessions/{session['id']}/git/status").json()
    assert status["branch"] == "main"


def test_clone_registers_the_checkout(client: TestClient, tmp_path: Path) -> None:
    source = tmp_path / "origin" / "demo.git"
    _init_repo(tmp_path / "seed")
    source.parent.mkdir(parents=True)
    subprocess.run(
        ["git", "clone", "--bare", str(tmp_path / "seed"), str(source)],
        check=True,
        capture_output=True,
    )
    # A local bare repository, reached through a URL form the route accepts.
    url = f"ssh://localhost{source}"
    parent = tmp_path / "clones"

    import agent_server.routes.repositories as routes

    real_run = subprocess.run

    def fake_run(cmd, **kwargs):
        # Swap the ssh URL for the path so the test needs no ssh server.
        if cmd[:3] == ["git", "clone", "--"]:
            cmd = [*cmd[:3], str(source), cmd[4]]
        return real_run(cmd, **kwargs)

    routes.subprocess.run = fake_run  # type: ignore[assignment]
    try:
        cloned = client.post(
            "/v1/repositories/clone", json={"url": url, "parent": str(parent)}
        )
    finally:
        routes.subprocess.run = real_run  # type: ignore[assignment]

    assert cloned.status_code == 201, cloned.text
    body = cloned.json()
    assert body["name"] == "demo"
    assert body["isGit"] is True
    assert Path(body["path"]) == (parent / "demo").resolve()
    assert (parent / "demo" / "README.md").is_file()
    assert [row["id"] for row in client.get("/v1/repositories").json()["data"]] == [
        body["id"]
    ]


def test_clone_rejects_input_that_is_not_a_git_url(
    client: TestClient, tmp_path: Path
) -> None:
    for bad in ["", "not a url", "--upload-pack=touch /tmp/x", "/etc/passwd"]:
        refused = client.post(
            "/v1/repositories/clone", json={"url": bad, "parent": str(tmp_path)}
        )
        assert refused.status_code == 400, bad


def test_clone_will_not_overwrite_an_existing_folder(
    client: TestClient, tmp_path: Path
) -> None:
    (tmp_path / "demo").mkdir()
    (tmp_path / "demo" / "keep.txt").write_text("mine", encoding="utf-8")
    refused = client.post(
        "/v1/repositories/clone",
        json={"url": "https://example.com/org/demo.git", "parent": str(tmp_path)},
    )
    assert refused.status_code == 409
    assert (tmp_path / "demo" / "keep.txt").read_text(encoding="utf-8") == "mine"


def test_clone_reports_why_git_failed(client: TestClient, tmp_path: Path) -> None:
    failed = client.post(
        "/v1/repositories/clone",
        json={"url": "https://127.0.0.1:1/org/exist.git", "parent": str(tmp_path)},
    )
    assert failed.status_code == 400
    assert failed.json()["detail"]
    assert not (tmp_path / "exist").exists()


def test_clone_hidden_when_flag_off(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SANDWALK_CODING_FEATURES", raising=False)
    app = create_app(store_path=tmp_path / "agent.db", allowed_hosts=["testserver"])
    with TestClient(app) as test_client:
        hidden = test_client.post(
            "/v1/repositories/clone", json={"url": "https://example.com/a/b.git"}
        )
        assert hidden.status_code == 404
