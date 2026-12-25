"""FastAPI transport for the FastFold agent application service."""

from __future__ import annotations

import asyncio
import contextlib
import os
import secrets
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware

from _version import __version__
from agent_server.account_service import AccountService
from agent_server.app_deps import AppDeps
from agent_server.auth_settings import load_settings, resolve_effective_api_key
from agent_server.connectors.service import ConnectorService
from agent_server.datasets_service import DatasetsService
from agent_server.integrations_service import IntegrationsService
from agent_server.library import LibraryService
from agent_server.mcp_service import McpService
from agent_server.models_service import ModelsService
from agent_server.offline_mode import init_offline_mode, start_offline_periodic_checks
from agent_server.pty_manager import PtyManager
from agent_server.routes import register_all_routes
from agent_server.routes.auth import register_auth_middleware
from agent_server.sandbox_events import sandbox_event_bus
from agent_server.sandbox_settings_service import SandboxSettingsService
from agent_server.service import AgentService
from agent_server.session_event_bus import session_event_bus
from agent_server.settings_service import SettingsService
from agent_server.sites_service import SitesService
from agent_server.skills_service import SkillsService
from agent_server.specialists_service import SpecialistsService
from agent_server.store import AgentStore
from agent_server.tools_service import ToolsService

# Cheap fingerprint poll. Full online backups only run when the live DB
# changed and at least BACKUP_MIN_INTERVAL_SECONDS have passed — so idle
# servers stay quiet, and heavy write bursts coalesce instead of copying
# the whole file every couple of minutes.
BACKUP_POLL_SECONDS = 60.0
BACKUP_MIN_INTERVAL_SECONDS = 300.0


async def _keep_backup_fresh(store: AgentStore) -> None:
    """Snapshot the database when it changes, coalesced to a few minutes."""
    import logging
    import time

    from agent_server.store_heal import database_fingerprint, refresh_healthy_backup

    logger = logging.getLogger("agent_server")
    last_backup_at = 0.0
    last_fp = database_fingerprint(store.path)
    while True:
        try:
            await asyncio.sleep(BACKUP_POLL_SECONDS)
            fp = database_fingerprint(store.path)
            if fp == last_fp:
                continue
            now = time.monotonic()
            if now - last_backup_at < BACKUP_MIN_INTERVAL_SECONDS:
                continue
            # Online backup API — safe against a live WAL database.
            wrote = await asyncio.to_thread(refresh_healthy_backup, store.path, force=False)
            if wrote is True:
                last_backup_at = now
                last_fp = database_fingerprint(store.path)
            elif wrote is False:
                last_fp = fp
            # wrote is None → failed; keep last_fp so the next eligible poll retries.
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.debug("Periodic DB backup refresh failed", exc_info=True)


DEFAULT_LOCAL_ORIGINS = [
    "http://127.0.0.1:8969",
    "http://localhost:8969",
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    # Tauri desktop (dev Vite + packaged custom protocol)
    "http://127.0.0.1:1420",
    "http://localhost:1420",
    "tauri://localhost",
    "https://tauri.localhost",
    "http://tauri.localhost",
]


def create_app(
    *,
    store_path: Path | None = None,
    api_key: str | None = None,
    allowed_origins: list[str] | None = None,
    allowed_hosts: list[str] | None = None,
) -> FastAPI:
    store = AgentStore(store_path, exclusive=True)
    if store.last_heal_note:
        import logging

        logging.getLogger("agent_server").warning("%s", store.last_heal_note)
    service = AgentService(store)
    bench_store = AgentStore(store.path.with_name("bench-agent.db"), exclusive=True)
    bench_service = AgentService(bench_store)
    # Runs already created their project only on the bench database.
    for project in bench_store.list_projects():
        store.insert_project_copy(project)
    library_service = LibraryService(store, service)
    connector_service = ConnectorService(store, service)
    integrations_service = IntegrationsService()
    pty_manager = PtyManager()
    public_base = (
        os.environ.get("FASTFOLD_SERVER_URL")
        or os.environ.get("FASTFOLD_AGENT_URL")
        or "http://127.0.0.1:8787"
    ).rstrip("/")
    mcp_service = McpService(store, public_base_url=public_base)
    backend_id = str(uuid.uuid5(uuid.NAMESPACE_URL, str(store.path.resolve())))
    shutdown_event = threading.Event()

    # Persisted auth settings; CLI/env --api-key overrides the effective key.
    auth_settings = load_settings(create_if_missing=False)
    if not auth_settings.secret_key:
        auth_settings.secret_key = secrets.token_urlsafe(32)
    effective_api_key = resolve_effective_api_key(
        cli_api_key=api_key,
        settings=auth_settings,
    )
    # When caller passes an explicit key (tests / --api-key), always enforce it.
    enforce_auth = bool((api_key or "").strip()) or bool(
        auth_settings.auth_enabled and effective_api_key
    )
    runtime_api_key = effective_api_key if enforce_auth else None

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        # Initialize offline mode detection before any service starts.
        # This prevents noisy error logs when the user has no internet.
        await init_offline_mode()
        # Start periodic health checks in background
        offline_task = asyncio.create_task(start_offline_periodic_checks())
        shutdown_event.clear()
        # Re-sync on startup in case config changed while the process was idle,
        # or tests construct the app without going through run_server().
        try:
            from agent.config import sync_process_env_from_config

            sync_process_env_from_config()
        except Exception:
            pass
        try:
            from agent.deepagents_runtime.llm_http import install_stable_tls_httpx

            install_stable_tls_httpx()
        except Exception:
            pass
        # `kill -USR1 <pid>` dumps every thread's Python stack to stderr. The
        # only way to see where a run is stuck on macOS without root (py-spy
        # needs sudo there). No-op on platforms without SIGUSR1.
        try:
            import faulthandler
            import signal
            import sys

            if hasattr(signal, "SIGUSR1"):
                # chain=False: the default SIGUSR1 action terminates the process.
                faulthandler.register(
                    signal.SIGUSR1, file=sys.stderr, all_threads=True, chain=False
                )
            if hasattr(signal, "SIGUSR2"):
                # Thread stacks show a run's loop idle in select(); this shows
                # the *coroutine* each active run is awaiting.
                def _dump_run_coroutines(_signum, _frame):  # noqa: ANN001
                    import traceback

                    runners = getattr(service, "_active_runners", {}) or {}
                    print(f"\n=== {len(runners)} active run(s) ===", file=sys.stderr)
                    for sid, runner in list(runners.items()):
                        loop = getattr(runner, "_active_loop", None)
                        if loop is None:
                            print(f"--- {sid}: no loop", file=sys.stderr)
                            continue
                        try:
                            tasks = asyncio.all_tasks(loop)
                        except Exception as exc:  # noqa: BLE001
                            print(f"--- {sid}: all_tasks failed: {exc}", file=sys.stderr)
                            continue
                        for task in tasks:
                            print(f"--- {sid}: {task.get_coro()!r}", file=sys.stderr)
                            # Walk the await chain: task coro → cr_await → … so
                            # the innermost suspended frame (the real wait) shows.
                            node = task.get_coro()
                            depth = 0
                            while node is not None and depth < 60:
                                frame = getattr(node, "cr_frame", None) or getattr(
                                    node, "gi_frame", None
                                )
                                if frame is not None:
                                    code = frame.f_code
                                    print(
                                        f'  [{depth}] File "{code.co_filename}", line {frame.f_lineno}, in {code.co_name}',
                                        file=sys.stderr,
                                    )
                                nxt = getattr(node, "cr_await", None) or getattr(
                                    node, "gi_yieldfrom", None
                                )
                                if nxt is None:
                                    print(f"  [{depth}] awaiting: {node!r}"[:300], file=sys.stderr)
                                node = nxt
                                depth += 1
                    # Async generators (e.g. ChatModel._astream) hide behind
                    # `async_generator_asend`; list the running ones directly.
                    import gc
                    import types

                    print("=== running async generators ===", file=sys.stderr)
                    for obj in gc.get_objects():
                        if not isinstance(obj, types.AsyncGeneratorType) or not obj.ag_running:
                            continue
                        frame = obj.ag_frame
                        if frame is None:
                            continue
                        code = frame.f_code
                        if "site-packages/asyncio" in code.co_filename:
                            continue
                        print(
                            f'  agen {code.co_name} File "{code.co_filename}", line {frame.f_lineno}',
                            file=sys.stderr,
                        )
                        inner = obj.ag_await
                        d = 0
                        while inner is not None and d < 40:
                            fr = getattr(inner, "cr_frame", None) or getattr(
                                inner, "ag_frame", None
                            )
                            if fr is not None:
                                print(
                                    f'     [{d}] File "{fr.f_code.co_filename}", line {fr.f_lineno}, in {fr.f_code.co_name}',
                                    file=sys.stderr,
                                )
                            nxt = getattr(inner, "cr_await", None) or getattr(
                                inner, "ag_await", None
                            )
                            if nxt is None:
                                print(f"     [{d}] awaiting: {inner!r}"[:300], file=sys.stderr)
                            inner = nxt
                            d += 1
                    del traceback
                    sys.stderr.flush()

                signal.signal(signal.SIGUSR2, _dump_run_coroutines)
        except Exception:
            pass
        sandbox_event_bus.bind_loop(asyncio.get_running_loop())
        session_event_bus.bind_loop(asyncio.get_running_loop())
        pty_manager.bind_loop(asyncio.get_running_loop())
        from agent_server.bench_service.runtime import (
            api_executor_workers,
            start_bench_runtime,
        )

        api_pool = ThreadPoolExecutor(
            max_workers=api_executor_workers(),
            thread_name_prefix="sandwalk-api",
        )
        asyncio.get_running_loop().set_default_executor(api_pool)
        try:
            start_bench_runtime()
        except Exception:
            import logging

            logging.getLogger("agent_server").exception(
                "Bench runtime failed to start; bench will share the API loop"
            )
        # Inbound connectors are best-effort: a Slack outage must not stop the
        # server from booting. Also skip entirely when offline to avoid noisy
        # connection errors that spam the logs and waste CPU on retries.
        try:
            from agent_server.offline_mode import is_offline

            if not is_offline():
                await connector_service.start()
            else:
                import logging

                logging.getLogger("agent_server").info("Skipping Slack connectors (offline mode)")
        except Exception:
            import logging

            logging.getLogger("agent_server").exception("Connector startup failed")
        backup_task = asyncio.create_task(_keep_backup_fresh(store))
        from agent_server.automations_service import AutomationsService
        from agent_server.ssh_service import SshService

        automations_scheduler = AutomationsService(
            store, agent_service=service, ssh_service=SshService(store)
        )
        scheduler_task = asyncio.create_task(
            automations_scheduler.start_scheduler_loop(poll_seconds=15.0)
        )
        yield
        shutdown_event.set()
        automations_scheduler.stop_scheduler_loop()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            scheduler_task.cancel()
            await scheduler_task
        # Cancel offline periodic checks
        with contextlib.suppress(asyncio.CancelledError, Exception):
            offline_task.cancel()
            await offline_task
        from agent_server.store.event_notifier import EVENT_NOTIFIER

        EVENT_NOTIFIER.wake_all()
        backup_task.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await backup_task
        await connector_service.stop()
        await pty_manager.shutdown()
        try:
            from agent_server.bench_service.runtime import stop_bench_runtime

            stop_bench_runtime()
        except Exception:
            pass
        await service.shutdown()
        try:
            await bench_service.shutdown()
        except Exception:
            pass
        try:
            api_pool.shutdown(wait=False, cancel_futures=True)
        except Exception:
            pass
        store.close()
        try:
            bench_store.close()
        except Exception:
            pass

    app = FastAPI(
        title="sandwalk",
        version=__version__,
        lifespan=lifespan,
    )
    app.state.store = store
    app.state.agent_service = service
    app.state.auth_settings = auth_settings
    app.state.runtime_api_key = runtime_api_key
    app.state.shutdown_event = shutdown_event

    deps = AppDeps(
        app=app,
        store=store,
        service=service,
        skills_service=SkillsService(),
        specialists_service=SpecialistsService(store),
        integrations_service=integrations_service,
        settings_service=SettingsService(),
        sites_service=SitesService(store, public_base_url=public_base),
        sandbox_settings_service=SandboxSettingsService(),
        account_service=AccountService(integrations=integrations_service),
        models_service=ModelsService(),
        datasets_service=DatasetsService(),
        tools_service=ToolsService(),
        pty_manager=pty_manager,
        mcp_service=mcp_service,
        library_service=library_service,
        connector_service=connector_service,
        backend_id=backend_id,
        cli_api_key=api_key,
        bench_store=bench_store,
        bench_service=bench_service,
    )
    # Headless CLI (`sandwalk eval`) and tests can reuse the same wiring.
    app.state.deps = deps
    from agent_server.capy import bind_capy_deps

    bind_capy_deps(deps)
    from agent_server.agent_command_terminals import bind_agent_terminal_deps

    bind_agent_terminal_deps(deps)

    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=allowed_hosts or ["127.0.0.1", "localhost", "testserver"],
    )

    register_auth_middleware(app, deps)

    # CORS must be outermost so early 401s from require_api_key still get
    # Access-Control-* headers (otherwise the browser surfaces "Failed to fetch").
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins or DEFAULT_LOCAL_ORIGINS,
        # Browser/Vite localhost, plus packaged Tauri origins (tauri:// / tauri.localhost).
        allow_origin_regex=(
            r"(https?://(localhost|127\.0\.0\.1|tauri\.localhost)(:\d+)?)"
            r"|(tauri://localhost)"
        ),
        allow_credentials=True,
        # WebView2 treats tauri.localhost → 127.0.0.1 as a private-network
        # request and fails the preflight unless this is set.
        allow_private_network=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "authorization",
            "content-type",
            "last-event-id",
            "x-api-key",
            "cookie",
            "x-sandwalk-client",
        ],
        expose_headers=["content-disposition"],
    )

    register_all_routes(app, deps)

    # Optional production UI (Vite dist/). Registered last so /v1/* stays first.
    from agent_server.static_ui import mount_static_ui, resolve_ui_dist

    ui_dist = resolve_ui_dist()
    app.state.ui_dist = ui_dist
    if ui_dist is not None:
        mount_static_ui(app, ui_dist)

    return app
