"""GitHub routes stay behind the coding flag and talk to a stubbed client."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agent_server.app import create_app
from agent_server.github_service import client as github_client


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("SANDWALK_CODING_FEATURES", "1")
    app = create_app(store_path=tmp_path / "agent.db", allowed_hosts=["testserver"])
    with TestClient(app) as test_client:
        yield test_client


def test_github_routes_hidden_when_flag_off(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("SANDWALK_CODING_FEATURES", raising=False)
    app = create_app(store_path=tmp_path / "agent.db", allowed_hosts=["testserver"])
    with TestClient(app) as test_client:
        assert test_client.get("/v1/github/status").status_code == 404


def test_status_and_repos_use_the_stubbed_client(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(github_client.GitHubClient, "viewer", lambda self: {"login": "ada"})
    monkeypatch.setattr(
        github_client.GitHubClient,
        "list_repos",
        lambda self, query="": [
            {
                "fullName": "ada/app",
                "cloneUrl": "https://github.com/ada/app.git",
                "private": True,
                "description": None,
            }
        ],
    )
    monkeypatch.setattr(github_client, "resolve_github_token", lambda: "token")
    monkeypatch.setattr(
        "agent_server.routes.github.GitHubClient",
        github_client.GitHubClient,
    )
    # Force a token so status does not depend on the machine's gh login.
    monkeypatch.setattr(
        github_client.GitHubClient,
        "__init__",
        lambda self, token=None: setattr(self, "token", "token"),
    )

    status = client.get("/v1/github/status").json()
    assert status["signedIn"] is True
    assert status["login"] == "ada"
    repos = client.get("/v1/github/repos").json()["repos"]
    assert repos[0]["fullName"] == "ada/app"


def test_create_pull_returns_the_github_payload(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        github_client.GitHubClient,
        "__init__",
        lambda self, token=None: setattr(self, "token", "token"),
    )
    monkeypatch.setattr(
        github_client.GitHubClient,
        "create_pull",
        lambda self, owner, repo, **kwargs: {
            "html_url": f"https://github.com/{owner}/{repo}/pull/1",
            "title": kwargs["title"],
        },
    )
    created = client.post(
        "/v1/github/pulls",
        json={
            "owner": "ada",
            "repo": "app",
            "title": "Ship it",
            "head": "feature",
            "base": "main",
        },
    )
    assert created.status_code == 200
    assert created.json()["html_url"].endswith("/pull/1")
