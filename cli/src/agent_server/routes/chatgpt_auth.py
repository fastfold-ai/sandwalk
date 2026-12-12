"""Sign in with ChatGPT routes: start, status, logout, and the loopback callback.

OpenAI's open-source flow redirects the browser to
``http://127.0.0.1:<port>/auth/callback``. The port may vary per attempt but
the path may not, so this module runs its own small loopback HTTP server on
an ephemeral port instead of reusing the API's ``/v1`` namespace. One
listener serves one sign-in attempt, then exits.
"""

from __future__ import annotations

import asyncio
import secrets
import threading
import time
import urllib.parse
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException

from agent.config import chatgpt_auth, codex_login
from agent.config.constants import CONFIG_DIR
from agent_server.app_deps import AppDeps
from agent_server.models import ChatGPTAccountRequest, ChatGPTAuthStart, ChatGPTAuthStatus
from agent_server.routes.oauth_return_page import render_oauth_return_page

# Give the user long enough to finish OpenAI's consent screen.
LISTENER_TIMEOUT_S = 10 * 60

# state -> result once the callback has run. Polled by /v1/auth/chatgpt/status.
_results: dict[str, dict[str, Any]] = {}
_results_lock = threading.Lock()
# Codex login in progress, then the ChatGPT API sign-in that follows it.
_codex_waits: dict[str, dict[str, Any]] = {}
_codex_lock = threading.Lock()


def _record(state: str, payload: dict[str, Any]) -> None:
    with _results_lock:
        _results[state] = payload


def _take_result(state: str) -> dict[str, Any] | None:
    with _results_lock:
        return _results.pop(state, None)


def _peek_result(state: str) -> dict[str, Any] | None:
    with _results_lock:
        return _results.get(state)


def _first(query: dict[str, list[str]], key: str) -> str | None:
    values = query.get(key) or []
    return values[0] if values else None


class _CallbackHandler(BaseHTTPRequestHandler):
    server: _LoopbackServer

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002 - BaseHTTPRequestHandler API
        return

    def _page(self, *, status: int, ok: bool, title: str, detail: str) -> None:
        html = render_oauth_return_page(
            ok=ok,
            title=title,
            detail=detail,
            tag_label="ChatGPT plan",
        )
        body = html.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != chatgpt_auth.CALLBACK_PATH:
            self._page(status=404, ok=False, title="Not found", detail="Unexpected callback path.")
            return
        query = urllib.parse.parse_qs(parsed.query)
        state = str(_first(query, "state") or "")
        expected = self.server.expected_state
        if not state or state != expected:
            self._page(
                status=400,
                ok=False,
                title="Sign-in did not match",
                detail="This callback belongs to a different sign-in attempt. Close this tab and try again in Sandwalk.",
            )
            return

        error = _first(query, "error")
        if error:
            description = str(_first(query, "error_description") or "")
            message = (
                "You did not allow Sandwalk to use your ChatGPT plan."
                if error == "access_denied"
                else (description or str(error))
            )
            _record(state, {"ok": False, "error": message})
            self._page(status=200, ok=False, title="Sign-in cancelled", detail=message)
            self.server.finished.set()
            return

        code = str(_first(query, "code") or "")
        if not code:
            _record(state, {"ok": False, "error": "OpenAI returned no authorization code."})
            self._page(status=400, ok=False, title="Sign-in failed", detail="OpenAI returned no authorization code.")
            self.server.finished.set()
            return

        try:
            creds = chatgpt_auth.complete_login(
                code=code,
                state=state,
                callback_client_id=str(_first(query, "client_id") or "") or None,
            )
        except chatgpt_auth.ChatGPTAuthError as exc:
            _record(state, {"ok": False, "error": str(exc)})
            self._page(status=400, ok=False, title=exc.title, detail=str(exc))
            self.server.finished.set()
            return
        except Exception as exc:  # noqa: BLE001
            _record(state, {"ok": False, "error": f"Unexpected error: {exc}"})
            self._page(status=500, ok=False, title="Sign-in failed", detail=str(exc))
            self.server.finished.set()
            return

        # Models were auto-hidden while disconnected; make them visible now,
        # the same way saving an API key does for other providers.
        try:
            from agent.config import Config
            from agent_server.models_service.mutate import enable_models_for_provider

            cfg = Config.load()
            if enable_models_for_provider(cfg, chatgpt_auth.PROVIDER_KEY):
                cfg.save()
        except Exception:  # noqa: BLE001 - visibility is secondary to the login itself
            pass

        _record(state, {"ok": True, "email": creds.email})
        self._page(
            status=200,
            ok=True,
            title="Connected to ChatGPT",
            detail=(
                f"Signed in as {creds.email}. You can close this tab and return to Sandwalk."
                if creds.email
                else "You can close this tab and return to Sandwalk."
            ),
        )
        self.server.finished.set()


class _LoopbackServer(HTTPServer):
    allow_reuse_address = False

    def __init__(self, expected_state: str):
        super().__init__(("127.0.0.1", 0), _CallbackHandler)
        self.expected_state = expected_state
        self.finished = threading.Event()


def _serve_until_done(server: _LoopbackServer) -> None:
    deadline = threading.Timer(LISTENER_TIMEOUT_S, server.finished.set)
    deadline.daemon = True
    deadline.start()
    try:
        while not server.finished.is_set():
            server.handle_request()
    finally:
        deadline.cancel()
        if _peek_result(server.expected_state) is None:
            _record(
                server.expected_state,
                {"ok": False, "error": "Sign-in timed out. Try again."},
            )
        server.server_close()


def start_login_listener(*, fresh: bool = False) -> dict[str, Any]:
    """Bind a one-shot loopback listener and build the authorize URL.

    Shared by the ``/v1/auth/chatgpt/start`` route and ``sandwalk login
    chatgpt``. Returns ``{url, state, wait}`` where ``wait(timeout)`` blocks
    until the browser callback has been handled and returns its result dict.
    """
    server = _LoopbackServer("pending")
    port = server.server_address[1]
    redirect_uri = f"http://127.0.0.1:{port}{chatgpt_auth.CALLBACK_PATH}"
    try:
        started = chatgpt_auth.begin_login(redirect_uri=redirect_uri, fresh=fresh)
    except chatgpt_auth.ChatGPTAuthError:
        server.server_close()
        raise
    server.expected_state = started["state"]
    server.timeout = 1.0
    thread = threading.Thread(
        target=_serve_until_done,
        args=(server,),
        name="chatgpt-oauth-callback",
        daemon=True,
    )
    thread.start()

    def wait(timeout: float | None = None) -> dict[str, Any]:
        server.finished.wait(timeout)
        thread.join(timeout=5.0)
        return _take_result(started["state"]) or {"ok": False, "error": "Sign-in timed out. Try again."}

    return {"url": started["url"], "state": started["state"], "wait": wait, "server": server}


def _auth_mtime(home: Path | None) -> float:
    path = (home / "auth.json") if home is not None else codex_login.AUTH_FILE
    try:
        return path.stat().st_mtime
    except OSError:
        return 0.0


def begin_codex_login(*, fresh: bool) -> dict[str, Any]:
    """Open Codex's account picker. The API sign-in starts after it finishes."""
    from agent.plan_cli import (
        LoginCancelled,
        PlanCliError,
        attach_login_process,
        prepare_login,
        set_login_phase,
    )

    home: Path | None = None
    if fresh:
        home = CONFIG_DIR / "codex-accounts" / uuid.uuid4().hex[:12]
        home.mkdir(parents=True, exist_ok=True)
    before = _auth_mtime(home)
    state = secrets.token_urlsafe(24)
    phase = prepare_login("codex")
    with _codex_lock:
        _codex_waits[state] = {
            "home": home,
            "before": before,
            "fresh": fresh,
            "proc": None,
            "api": None,
            "started": time.time(),
        }

    def work() -> None:
        try:
            proc = codex_login.start_login(home)
            attach_login_process("codex", proc)
            set_login_phase("codex", "waiting")
        except LoginCancelled:
            return
        except (codex_login.CodexLoginError, PlanCliError, OSError) as exc:
            message = str(exc) or "Could not open Codex sign-in."
            with _codex_lock:
                item = _codex_waits.get(state)
                if item is not None:
                    item["error"] = message
            try:
                set_login_phase("codex", "error", message)
            except LoginCancelled:
                return
            return
        with _codex_lock:
            item = _codex_waits.get(state)
            if item is None:
                return
            item["proc"] = proc

    threading.Thread(target=work, name="codex-plan-login", daemon=True).start()
    return {"url": "", "state": state, "codex": True, "phase": phase}


def _codex_ready(item: dict[str, Any]) -> dict[str, str] | None:
    home: Path | None = item["home"]
    auth_file = (home / "auth.json") if home is not None else None
    ident = codex_login.identity(auth_file)
    if not ident:
        return None
    proc = item["proc"]
    changed = _auth_mtime(home) > float(item["before"])
    if changed or proc.poll() is not None:
        return ident
    return None


def _advance_codex(state: str, summary: dict[str, Any]) -> dict[str, Any]:
    with _codex_lock:
        item = _codex_waits.get(state)
    if item is None:
        return summary
    if time.time() - float(item["started"]) > LISTENER_TIMEOUT_S:
        with _codex_lock:
            _codex_waits.pop(state, None)
        raise HTTPException(status_code=400, detail="Sign-in timed out. Try again.")
    if item.get("error"):
        raise HTTPException(status_code=400, detail=str(item["error"]))
    ident = _codex_ready(item)
    if ident is None or item.get("proc") is None:
        summary["pending"] = True
        return summary
    if ident.get("email") and ident.get("plan"):
        chatgpt_auth.remember_plan(ident["email"], ident["plan"])
        summary = chatgpt_auth.status()
    api = item.get("api")
    if api is None:
        with _codex_lock:
            api = item.get("api")
            if api is None:
                item["api"] = "starting"
        if api is None:
            try:
                api = start_login_listener(fresh=bool(item["fresh"]))
            except chatgpt_auth.ChatGPTAuthError as exc:
                item["api"] = None
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            item["api"] = api
    if api == "starting":
        summary["pending"] = True
        return summary
    summary["pending"] = True
    summary["continue_url"] = api["url"]
    summary["continue_state"] = api["state"]
    return summary


def register_chatgpt_auth_routes(app: FastAPI, deps: AppDeps) -> None:
    _ = deps

    @app.get("/v1/auth/chatgpt/status", response_model=ChatGPTAuthStatus)
    async def chatgpt_status(state: str | None = None) -> ChatGPTAuthStatus:
        """Current connection. With ``state``, also report a pending attempt."""
        from agent.plan_cli import finish_login, login_status

        summary = chatgpt_auth.status()
        pending = False
        if state and state in _codex_waits:
            summary = _advance_codex(state, summary)
            pending = bool(summary.get("pending"))
        elif state:
            result = _peek_result(state)
            if result is None:
                pending = True
            else:
                _take_result(state)
                if result.get("cancelled"):
                    pending = False
                elif not result.get("ok"):
                    raise HTTPException(status_code=400, detail=str(result.get("error") or "Sign-in failed."))
                else:
                    summary = chatgpt_auth.status()
        progress = login_status("codex")
        if summary.get("connected") and progress["phase"] in {"installing", "waiting"}:
            finish_login("codex")
            progress = login_status("codex")
        if progress["phase"] in {"installing", "waiting"}:
            pending = True
        return ChatGPTAuthStatus(
            **{key: value for key, value in summary.items() if key != "pending"},
            pending=pending,
            login_phase=str(progress["phase"] or "idle"),
            login_detail=progress["detail"],
        )

    @app.post("/v1/auth/chatgpt/start", response_model=ChatGPTAuthStart)
    async def chatgpt_start(fresh: bool = False, codex: bool = False) -> ChatGPTAuthStart:
        """Open a loopback listener and return the OpenAI authorize URL.

        ``fresh`` starts a second account and keeps the one already connected.
        ``codex`` opens Codex's account picker first, then the API sign-in.
        """
        try:
            if codex:
                started = await asyncio.to_thread(begin_codex_login, fresh=fresh)
            else:
                started = start_login_listener(fresh=fresh)
        except chatgpt_auth.ChatGPTAuthError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return ChatGPTAuthStart(
            url=started["url"],
            state=started["state"],
            codex=bool(started.get("codex")),
            phase=str(started.get("phase") or "waiting"),
        )

    @app.post("/v1/auth/chatgpt/cancel", response_model=ChatGPTAuthStatus)
    async def chatgpt_cancel(state: str | None = None) -> ChatGPTAuthStatus:
        """Stop an in-progress Codex install or browser sign-in."""
        from agent.plan_cli import cancel_login

        cancel_login("codex")
        with _codex_lock:
            keys = [state] if state and state in _codex_waits else list(_codex_waits)
            items = [(key, _codex_waits.pop(key, None)) for key in keys]
        for key, item in items:
            if not item or not key:
                continue
            api = item.get("api")
            if isinstance(api, dict):
                server = api.get("server")
                if server is not None:
                    server.finished.set()
                api_state = str(api.get("state") or "")
                if api_state:
                    _record(api_state, {"ok": False, "cancelled": True})
            if key:
                _record(key, {"ok": False, "cancelled": True})
        return ChatGPTAuthStatus(**chatgpt_auth.status(), pending=False, login_phase="idle")

    @app.post("/v1/auth/chatgpt/activate", response_model=ChatGPTAuthStatus)
    async def chatgpt_activate(body: ChatGPTAccountRequest) -> ChatGPTAuthStatus:
        try:
            await asyncio.to_thread(chatgpt_auth.activate_account, body.account_id)
        except chatgpt_auth.ChatGPTAuthError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return ChatGPTAuthStatus(**chatgpt_auth.status())

    @app.post("/v1/auth/chatgpt/remove", response_model=ChatGPTAuthStatus)
    async def chatgpt_remove(body: ChatGPTAccountRequest) -> ChatGPTAuthStatus:
        await asyncio.to_thread(chatgpt_auth.remove_account, body.account_id)
        summary = chatgpt_auth.status()
        if not summary["connected"]:
            from agent.config import Config
            from agent_server.models_service.mutate import disable_models_for_provider

            cfg = Config.load()
            if disable_models_for_provider(cfg, chatgpt_auth.PROVIDER_KEY):
                cfg.save()
        return ChatGPTAuthStatus(**summary)

    @app.post("/v1/auth/chatgpt/logout", response_model=ChatGPTAuthStatus)
    async def chatgpt_logout() -> ChatGPTAuthStatus:
        creds = await asyncio.to_thread(chatgpt_auth.load_credentials)
        if creds and creds.subject:
            await asyncio.to_thread(chatgpt_auth.remove_account, creds.subject)
        else:
            await asyncio.to_thread(chatgpt_auth.revoke_and_clear)
        summary = chatgpt_auth.status()
        if not summary["connected"]:
            from agent.config import Config
            from agent_server.models_service.mutate import disable_models_for_provider

            cfg = Config.load()
            if disable_models_for_provider(cfg, chatgpt_auth.PROVIDER_KEY):
                cfg.save()
        return ChatGPTAuthStatus(**summary)


__all__ = ["register_chatgpt_auth_routes", "start_login_listener"]
