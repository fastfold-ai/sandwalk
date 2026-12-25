"""Preview servers: only processes running from the chat's folder."""

from __future__ import annotations

import shutil
import socket
import subprocess
import sys
import time
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agent_server.app import create_app
from agent_server.preview_service.ports import parse_cwds, parse_listening

LSOF_LISTEN = """COMMAND     PID       USER   FD   TYPE             DEVICE SIZE/OFF NODE NAME
node      69502 juliocesar   20u  IPv4 0x1a2b3c4d5e6f7a8b      0t0  TCP 127.0.0.1:1420 (LISTEN)
node      69502 juliocesar   21u  IPv4 0x1a2b3c4d5e6f7a8c      0t0  TCP 127.0.0.1:1420 (LISTEN)
T3\\x20Cod 43147 juliocesar   45u  IPv6 0x1a2b3c4d5e6f7a8d      0t0  TCP *:3773 (LISTEN)
postgres    812 juliocesar    7u  IPv4 0x1a2b3c4d5e6f7a8e      0t0  TCP 192.168.1.20:5432 (LISTEN)
launchd       1       root   11u  IPv4 0x1a2b3c4d5e6f7a8f      0t0  TCP *:22 (LISTEN)
"""


def test_parse_listening_keeps_local_unprivileged_ports_once() -> None:
    rows = parse_listening(LSOF_LISTEN)
    assert [(row["port"], row["pid"], row["command"]) for row in rows] == [
        (1420, 69502, "node"),
        (3773, 43147, "T3 Cod"),
    ]
    assert rows[0]["url"] == "http://localhost:1420"


def test_parse_cwds_pairs_each_pid_with_its_folder() -> None:
    output = "p69502\nfcwd\nn/Users/dev/app\np43147\nfcwd\nn/\npbad\nn/ignored\n"
    assert parse_cwds(output) == {69502: "/Users/dev/app", 43147: "/"}


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("SANDWALK_CODING_FEATURES", "1")
    app = create_app(store_path=tmp_path / "agent.db", allowed_hosts=["testserver"])
    with TestClient(app) as test_client:
        yield test_client


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _serve(folder: Path) -> tuple[subprocess.Popen[bytes], int]:
    port = _free_port()
    proc = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"],
        cwd=folder,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        with socket.socket() as probe:
            if probe.connect_ex(("127.0.0.1", port)) == 0:
                return proc, port
        time.sleep(0.05)
    proc.kill()
    raise AssertionError("test server did not start")


def test_routes_hidden_when_flag_off(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SANDWALK_CODING_FEATURES", raising=False)
    app = create_app(store_path=tmp_path / "agent.db", allowed_hosts=["testserver"])
    with TestClient(app) as test_client:
        assert test_client.get("/v1/sessions/x/preview/servers").status_code == 404


def test_unknown_session_is_not_found(client: TestClient) -> None:
    assert client.get("/v1/sessions/missing/preview/servers").status_code == 404


@pytest.mark.skipif(shutil.which("lsof") is None, reason="needs lsof")
def test_lists_and_stops_only_servers_from_the_chat_folder(
    client: TestClient, tmp_path: Path
) -> None:
    inside = tmp_path / "repo"
    (inside / "web").mkdir(parents=True)
    outside = tmp_path / "elsewhere"
    outside.mkdir()
    session = client.post(
        "/v1/sessions", json={"title": "Dev", "workspacePath": str(inside)}
    ).json()
    base = f"/v1/sessions/{session['id']}/preview/servers"

    mine, mine_port = _serve(inside / "web")
    other, other_port = _serve(outside)
    try:
        servers = client.get(base).json()["servers"]
        ports = {row["port"] for row in servers}
        assert mine_port in ports
        assert other_port not in ports

        refused = client.post(f"{base}/stop", json={"pid": other.pid})
        assert refused.status_code == 404
        assert other.poll() is None

        stopped = client.post(f"{base}/stop", json={"pid": mine.pid})
        assert stopped.status_code == 200
        assert mine.wait(timeout=10) is not None
    finally:
        for proc in (mine, other):
            if proc.poll() is None:
                proc.kill()
                proc.wait(timeout=10)


@pytest.mark.skipif(shutil.which("lsof") is None, reason="needs lsof")
def test_snapshot_reads_a_local_page(client: TestClient, tmp_path: Path) -> None:
    folder = tmp_path / "site"
    folder.mkdir()
    (folder / "index.html").write_text(
        "<html><head><title>Demo</title></head><body><h1>Hello preview</h1></body></html>"
    )
    session = client.post(
        "/v1/sessions", json={"title": "Snap", "workspacePath": str(folder)}
    ).json()
    proc, port = _serve(folder)
    try:
        snap = client.post(
            f"/v1/sessions/{session['id']}/preview/snapshot",
            json={"url": f"http://127.0.0.1:{port}/"},
        )
        assert snap.status_code == 200
        body = snap.json()
        assert body["title"] == "Demo"
        assert "Hello preview" in body["text"]
    finally:
        proc.kill()
        proc.wait(timeout=10)
