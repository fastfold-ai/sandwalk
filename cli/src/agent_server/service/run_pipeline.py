"""Full run pipeline: gather context, drive the agent, persist results."""

from __future__ import annotations

import asyncio
import logging
import threading
import time

from agent_server.service.agent_runner import run_existing_agent
from agent_server.service.context import build_run_context
from agent_server.service.emit_events import make_event_emitter

logger = logging.getLogger("agent_server")


class _RunPipelineMixin:
    async def _execute_run(
        self,
        *,
        session_id: str,
        run_id: str,
        content: str,
        workspace_path: str | None,
    ) -> None:
        try:
            emit_runtime_event = make_event_emitter(self.store, session_id, run_id)
            history = await asyncio.to_thread(self.store.list_messages, session_id)
            # Resolves MCP servers, which may refresh OAuth tokens over HTTPS —
            # never block the API loop on that (it serialized every request).
            run_context = await asyncio.to_thread(build_run_context, self.store, session_id)
            run_started_at = time.monotonic()

            def _on_runner_ready(runner: object) -> None:
                self._active_runners[session_id] = runner

            def _on_runner_done() -> None:
                if self._active_runners.get(session_id) is not None:
                    self._active_runners.pop(session_id, None)

            # Capacity gate: only so many agent threads at once, and only while
            # the machine has memory to spare. Waiting happens in the worker,
            # so the API loop keeps serving while this run is parked.
            from agent_server.run_admission import run_admission

            admission = run_admission()

            def _guarded_run() -> str:
                admission.acquire(
                    # `kind` lets the UI show this in the pane; plain activity
                    # snippets (reasoning, tool names) only feed the CLI spinner.
                    on_wait=lambda text: emit_runtime_event(
                        "activity", text=text, kind="capacity"
                    )
                )
                try:
                    return run_existing_agent(
                        content,
                        workspace_path,
                        emit_runtime_event,
                        history,
                        run_context.mcp_servers,
                        run_context.project_context,
                        run_context.specialist_instructions,
                        run_context.allowed_skill_names,
                        session_id,
                        run_context.sandbox_backend,
                        run_context.allowed_tool_names,
                        _on_runner_ready,
                        _on_runner_done,
                        run_context.provider,
                        run_context.model,
                        run_context.openai_profile_id,
                        run_context.capy_mode,
                    )
                finally:
                    admission.release()

            summary = await asyncio.to_thread(_guarded_run)
            agent_done_at = time.monotonic()
            last_stream_at = getattr(emit_runtime_event, "last_stream_at", None)
            logger.info(
                "[perf] run %s: agent thread %.2fs; tail after last token %s",
                run_id[:8],
                agent_done_at - run_started_at,
                f"{agent_done_at - last_stream_at:.2f}s"
                if last_stream_at
                else "n/a",
            )
            await asyncio.to_thread(self._checkpoint_builtin_turn, session_id, run_id)
            self._finish_run(session_id, run_id, summary, content)
            logger.info(
                "[perf] run %s: completion events +%.3fs after agent return",
                run_id[:8],
                time.monotonic() - agent_done_at,
            )
        except asyncio.CancelledError:
            try:
                from agent.hitl import get_approval_broker

                get_approval_broker().cancel(session_id, reason="Run cancelled")
            except Exception:  # noqa: BLE001
                pass
            self.store.set_session_status(session_id, "interrupted")
            self.store.append_event(
                session_id=session_id,
                run_id=run_id,
                event_type="run.interrupted",
                payload={"reason": "Run cancelled"},
            )
            raise
        except InterruptedError as exc:
            self.store.set_session_status(session_id, "interrupted")
            self.store.append_event(
                session_id=session_id,
                run_id=run_id,
                event_type="run.interrupted",
                payload={"reason": str(exc) or "Run interrupted"},
            )
        except TimeoutError as exc:
            # The capacity gate gave up; say so instead of a generic failure.
            logger.warning("Run %s timed out waiting for capacity", run_id[:8])
            self.store.set_session_status(session_id, "error")
            self.store.append_event(
                session_id=session_id,
                run_id=run_id,
                event_type="run.failed",
                payload={"error": str(exc) or "This run waited too long for capacity."},
            )
        except Exception:
            logger.exception(
                "Agent execution failed", extra={"session_id": session_id, "run_id": run_id}
            )
            self.store.set_session_status(session_id, "error")
            self.store.append_event(
                session_id=session_id,
                run_id=run_id,
                event_type="run.failed",
                payload={"error": "Agent run failed. Check the server logs for details."},
            )

    def _checkpoint_builtin_turn(self, session_id: str, run_id: str) -> None:
        """Snapshot a git checkout after a turn, so Changes can show the last turn.

        Coding-agent turns already do this. Only chats in a repository pay
        for it, and a failure never affects the run.
        """
        try:
            from agent.coding_agents.flag import coding_features_enabled

            if not coding_features_enabled():
                return
            session = self.store.get_session(session_id)
            cwd = getattr(session, "worktree_path", None) or getattr(session, "workspace_path", None)
            if not cwd:
                return
            from agent_server.git_service.checkpoints import capture_checkpoint
            from agent_server.git_service.repo import GitRepo

            if GitRepo(cwd).is_repo():
                capture_checkpoint(cwd, session_id=session_id, run_id=run_id)
        except Exception:  # noqa: BLE001
            logger.debug("checkpoint capture skipped", exc_info=True)

    def _finish_run(self, session_id: str, run_id: str, summary: str, content: str) -> None:
        assistant_message = self.store.add_message(
            session_id=session_id,
            role="assistant",
            content=summary,
        )
        self.store.append_event(
            session_id=session_id,
            run_id=run_id,
            event_type="assistant.message",
            payload={"message": assistant_message.model_dump(mode="json", by_alias=True)},
        )
        self.store.set_session_status(session_id, "idle")
        self.store.append_event(
            session_id=session_id,
            run_id=run_id,
            event_type="run.completed",
            payload={"messageId": assistant_message.id},
        )
        # Title generation is an LLM roundtrip. Run it AFTER completion events
        # and off the event loop — inline it froze the UI (and every request,
        # including the SSE stream) for seconds after streaming finished.
        current_session = self.store.get_session(session_id)
        if self._should_auto_title(current_session):
            threading.Thread(
                target=self._retitle_after_run,
                args=(session_id, run_id, content),
                name=f"retitle-{session_id[:8]}",
                daemon=True,
            ).start()
        if (
            current_session is not None
            and getattr(current_session, "source", None) not in {"bench", "capy"}
            and len(str(summary or "").strip()) >= 80
        ):
            threading.Thread(
                target=self._auto_distill_after_run,
                args=(session_id,),
                name=f"distill-{session_id[:8]}",
                daemon=True,
            ).start()

    def _auto_distill_after_run(self, session_id: str) -> None:
        """Best-effort background knowledge distillation after a substantive chat turn."""
        try:
            from agent_server.memory_service import MemoryService, load_memory_settings

            settings = load_memory_settings()
            if not settings.enabled or settings.distiller_mode == "manual":
                return
            svc = MemoryService(agent_store=self.store)
            svc.distill_session(session_id, is_background=True)
        except Exception:  # noqa: BLE001 — background distillation must never fail a run
            logger.debug("Background session distillation skipped", exc_info=True)

    def _retitle_after_run(self, session_id: str, run_id: str, content: str) -> None:
        try:
            from agent_server.title import (
                TitleResult,
                fallback_title_from_query,
                generate_session_title,
                should_attempt_llm_title,
            )

            current = self.store.get_session(session_id)
            if not self._should_auto_title(current):
                return
            history_for_title = [
                {"role": message.role, "content": message.content}
                for message in self.store.list_messages(session_id)
            ]
            if should_attempt_llm_title(history_for_title):
                result = generate_session_title(
                    history_for_title, fallback_query=content
                )
            else:
                # First turn: interim title from the user query (no LLM yet).
                result = TitleResult(
                    title=fallback_title_from_query(content),
                    final=False,
                )
            if not result.title:
                return
            updated_session = self.store.update_session(
                session_id,
                title=result.title,
                title_source="auto" if result.final else "pending",
            )
            if updated_session is not None:
                self.store.append_event(
                    session_id=session_id,
                    run_id=run_id,
                    event_type="session.updated",
                    payload={
                        "session": updated_session.model_dump(mode="json", by_alias=True)
                    },
                )
        except Exception:  # noqa: BLE001 — titling is best-effort, never fail a run
            logger.warning("Session retitle failed", exc_info=True)
