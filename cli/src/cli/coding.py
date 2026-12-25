"""`sandwalk coding` — profile, repositories, git, GitHub, preview, continue-on."""

from __future__ import annotations

from pathlib import Path

import typer
from rich.table import Table

from cli.app import app, console

coding_app = typer.Typer(
    help="Coding features: work profile, repositories, git, GitHub, preview, continue-on.",
    invoke_without_command=True,
)
app.add_typer(coding_app, name="coding")

repo_app = typer.Typer(help="Local repositories used by coding chats.")
git_app = typer.Typer(help="Git status, diff, commit, and push for a folder.")
github_app = typer.Typer(help="GitHub status, clone, create repo, and pull requests.")
preview_app = typer.Typer(help="Local dev servers and page snapshots.")
coding_app.add_typer(repo_app, name="repo")
coding_app.add_typer(git_app, name="git")
coding_app.add_typer(github_app, name="github")
coding_app.add_typer(preview_app, name="preview")


def _require_coding() -> None:
    from agent.coding_agents.flag import coding_features_enabled

    if not coding_features_enabled():
        console.print("[red]Coding features are off.[/red] Set SANDWALK_CODING_FEATURES=1.")
        raise typer.Exit(code=2)


def _folder(path: str | None) -> Path:
    folder = Path(path or ".").expanduser().resolve()
    if not folder.is_dir():
        console.print(f"[red]Folder does not exist:[/red] {folder}")
        raise typer.Exit(code=2)
    return folder


@coding_app.callback(invoke_without_command=True)
def coding_root(ctx: typer.Context) -> None:
    if ctx.invoked_subcommand is not None:
        return
    coding_profile()


@coding_app.command("profile")
def coding_profile(value: str | None = typer.Argument(None)) -> None:
    """Show or set the work profile: coding (default) or science."""
    from agent.config import Config

    cfg = Config.load()
    if value is None:
        console.print(f"  agent.work_profile = {cfg.get('agent.work_profile') or 'coding'}")
        return
    try:
        cfg.set("agent.work_profile", value)
    except ValueError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(code=2) from exc
    cfg.save()
    console.print(f"  [green]Set[/green] agent.work_profile = {cfg.get('agent.work_profile')}")


@repo_app.command("list")
def repo_list() -> None:
    """List registered repositories."""
    _require_coding()
    from agent_server.store import AgentStore

    rows = AgentStore().list_repositories()
    if not rows:
        console.print(
            "[dim]No repositories yet. Add one with `sandwalk coding repo add PATH`.[/dim]"
        )
        return
    table = Table(title="Repositories")
    table.add_column("Name")
    table.add_column("Path")
    for row in rows:
        table.add_row(row.name, row.path)
    console.print(table)


@repo_app.command("add")
def repo_add(path: str) -> None:
    """Register a local folder as a repository."""
    _require_coding()
    from agent_server.routes.repositories import _resolve_folder
    from agent_server.store import AgentStore

    folder = _resolve_folder(path)
    row = AgentStore().upsert_repository(str(folder))
    console.print(f"  [green]Added[/green] {row.name}  {row.path}")


@repo_app.command("clone")
def repo_clone(url: str, parent: str | None = typer.Option(None, "--parent")) -> None:
    """Clone a git URL and register the checkout."""
    _require_coding()
    from agent_server.routes.repositories import _clone
    from agent_server.store import AgentStore

    dest = _clone(url, parent)
    row = AgentStore().upsert_repository(str(dest.resolve()))
    console.print(f"  [green]Cloned[/green] {row.name}  {row.path}")


@git_app.command("status")
def git_status(path: str | None = typer.Option(None, "--path")) -> None:
    """Show branch and changed files."""
    _require_coding()
    from agent_server.git_service.repo import GitError, GitRepo

    try:
        status = GitRepo(_folder(path)).status()
    except GitError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(code=2) from exc
    console.print(f"  branch = {status.branch or '(none)'}")
    console.print(f"  dirty = {status.dirty}  ahead = {status.ahead}  behind = {status.behind}")
    for row in status.files:
        console.print(f"  {row['code']} {row['path']}")


@git_app.command("diff")
def git_diff(
    path: str | None = typer.Option(None, "--path"),
    scope: str = typer.Option("uncommitted", "--scope"),
) -> None:
    """Print a diff. Scope: uncommitted, staged, unstaged, branch, all."""
    _require_coding()
    from agent_server.git_service.checkpoints import diff_scope

    console.print(diff_scope(str(_folder(path)), scope=scope))


@git_app.command("commit")
def git_commit(
    message: str = typer.Option(..., "--message", "-m"),
    path: str | None = typer.Option(None, "--path"),
) -> None:
    """Commit all current changes."""
    _require_coding()
    from agent_server.git_service.repo import GitError, GitRepo

    try:
        sha = GitRepo(_folder(path)).commit(message)
    except GitError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(code=2) from exc
    console.print(f"  [green]Committed[/green] {sha}")


@git_app.command("push")
def git_push(path: str | None = typer.Option(None, "--path")) -> None:
    """Push the current branch."""
    _require_coding()
    from agent_server.git_service.repo import GitError, GitRepo

    try:
        out = GitRepo(_folder(path)).push()
    except GitError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(code=2) from exc
    console.print(out or "  [green]Pushed[/green]")


@github_app.command("status")
def github_status() -> None:
    """Show whether GitHub is signed in."""
    _require_coding()
    from agent_server.github_service.client import GitHubClient, GitHubError

    client = GitHubClient()
    if not client.token:
        console.print("  signed in = no")
        return
    try:
        user = client.viewer()
    except GitHubError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(code=2) from exc
    console.print(f"  signed in = yes  login = {user.get('login')}")


@github_app.command("repos")
def github_repos(query: str = typer.Argument("")) -> None:
    """List GitHub repositories for the signed-in account."""
    _require_coding()
    from agent_server.github_service.client import GitHubClient, GitHubError

    try:
        rows = GitHubClient().list_repos(query)
    except GitHubError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(code=2) from exc
    for row in rows:
        console.print(f"  {row['fullName']}  {row['cloneUrl']}")


@github_app.command("clone")
def github_clone(url: str, dest: str) -> None:
    """Clone a GitHub URL into DEST."""
    _require_coding()
    import subprocess

    target = Path(dest).expanduser().resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run(
        ["git", "clone", "--", url, str(target)],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        console.print(f"[red]{(proc.stderr or proc.stdout).strip()}[/red]")
        raise typer.Exit(code=2)
    from agent_server.store import AgentStore

    row = AgentStore().upsert_repository(str(target))
    console.print(f"  [green]Cloned[/green] {row.name}  {row.path}")


@github_app.command("create")
def github_create(
    name: str,
    path: str = typer.Option(".", "--path"),
    private: bool = typer.Option(True, "--private/--public"),
) -> None:
    """Create a GitHub repository and add it as origin."""
    _require_coding()
    import subprocess

    from agent_server.git_service.repo import GitRepo
    from agent_server.github_service.client import GitHubClient, GitHubError

    folder = _folder(path)
    repo = GitRepo(folder)
    if not repo.is_repo():
        repo.init()
    try:
        created = GitHubClient().create_repo(name, private=private)
    except GitHubError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(code=2) from exc
    clone_url = created.get("clone_url")
    if clone_url:
        subprocess.run(
            ["git", "remote", "add", "origin", str(clone_url)],
            cwd=str(folder),
            check=False,
        )
    console.print(f"  [green]Created[/green] {created.get('html_url') or name}")


@github_app.command("pr")
def github_pr(
    title: str = typer.Option(..., "--title"),
    owner: str = typer.Option(..., "--owner"),
    repo: str = typer.Option(..., "--repo"),
    head: str = typer.Option(..., "--head"),
    base: str = typer.Option("main", "--base"),
    body: str = typer.Option("", "--body"),
) -> None:
    """Create a pull request."""
    _require_coding()
    from agent_server.github_service.client import GitHubClient, GitHubError

    try:
        pr = GitHubClient().create_pull(owner, repo, title=title, head=head, base=base, body=body)
    except GitHubError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(code=2) from exc
    console.print(f"  [green]PR[/green] {pr.get('html_url')}")


@preview_app.command("servers")
def preview_servers(path: str | None = typer.Option(None, "--path")) -> None:
    """List local servers started from a folder."""
    _require_coding()
    from agent_server.preview_service.ports import list_session_servers

    rows = list_session_servers(_folder(path))
    if not rows:
        console.print("[dim]No servers from this folder.[/dim]")
        return
    for row in rows:
        console.print(f"  {row['url']}  pid={row['pid']}  {row['command']}")


@preview_app.command("stop")
def preview_stop(
    pid: int,
    path: str | None = typer.Option(None, "--path"),
) -> None:
    """Stop a server started from a folder."""
    _require_coding()
    from agent_server.preview_service.ports import stop_session_server

    if not stop_session_server(_folder(path), pid):
        console.print("[red]That process is not a server of this folder.[/red]")
        raise typer.Exit(code=2)
    console.print(f"  [green]Stopped[/green] {pid}")


@preview_app.command("snapshot")
def preview_snapshot(url: str) -> None:
    """Print the title and text of a web page."""
    _require_coding()
    from agent_server.routes.preview import _snapshot_url

    try:
        snap = _snapshot_url(url)
    except ValueError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(code=2) from exc
    console.print(f"  {snap['title']}")
    console.print(snap["text"])


@coding_app.command("continue")
def coding_continue(
    session_id: str,
    base_url: str = typer.Option(..., "--url", help="Local end of the SSH tunnel."),
    api_key: str | None = typer.Option(None, "--api-key"),
) -> None:
    """Send a chat to the Sandwalk server at the other end of an SSH tunnel."""
    _require_coding()
    import httpx

    from agent_server import continue_on
    from agent_server.routes.continue_on import _tunnel_url
    from agent_server.store import AgentStore

    target = _tunnel_url(base_url)
    bundle = continue_on.build_bundle(AgentStore(), session_id)
    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
    try:
        response = httpx.post(
            f"{target}/v1/sessions/import",
            json={"bundle": bundle},
            headers=headers,
            timeout=900,
        )
    except httpx.HTTPError as exc:
        console.print(f"[red]Could not reach the other machine:[/red] {exc}")
        raise typer.Exit(code=2) from exc
    if response.status_code >= 400:
        console.print(f"[red]{response.text}[/red]")
        raise typer.Exit(code=2)
    payload = response.json()
    session = payload.get("session") or {}
    console.print(f"  [green]Continued[/green] {session.get('id')}  {session.get('title')}")
