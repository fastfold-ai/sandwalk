"""Replayable event log."""

from __future__ import annotations

import json
import uuid
from datetime import datetime
from typing import Any

from agent_server.models import EventEnvelope
from agent_server.store.event_notifier import EVENT_NOTIFIER
from agent_server.store.util import utc_now

RUN_END_TYPES = ("run.completed", "run.failed", "run.interrupted")


class EventMixin:
    def append_event(
        self,
        *,
        session_id: str,
        event_type: str,
        payload: dict[str, Any],
        run_id: str | None = None,
        notify: bool = True,
    ) -> EventEnvelope:
        event_id = str(uuid.uuid4())
        timestamp = utc_now()
        with self._write_lock, self._connect() as connection:
            cursor = connection.execute(
                """
                INSERT INTO events(id, session_id, run_id, timestamp, type, payload)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    event_id,
                    session_id,
                    run_id,
                    timestamp.isoformat(),
                    event_type,
                    json.dumps(payload, separators=(",", ":"), default=str),
                ),
            )
            sequence = int(cursor.lastrowid or 0)
        # Wake SSE pollers immediately (outside the write lock). Bench
        # cells poll session status instead of SSE — skip the wake.
        if notify:
            EVENT_NOTIFIER.notify(session_id)
        if event_type in {
            "run.completed",
            "run.failed",
            "run.awaiting_approval",
        }:
            self._publish_run_lifecycle(session_id, event_type)
        return EventEnvelope(
            id=event_id,
            session_id=session_id,
            run_id=run_id,
            sequence=sequence,
            timestamp=timestamp,
            type=event_type,
            payload=payload,
        )

    def _publish_run_lifecycle(self, session_id: str, event_type: str) -> None:
        """Fan run finish/HITL out on the global session bus.

        Per-session SSE only reaches chats the UI already subscribed to. Slack
        (and any other background chat) needs this so the desktop can mark
        unread, Dock badge, and banners without that stream.
        """
        session = self.get_session(session_id)
        if session is None or getattr(session, "source", None) in {"bench", "capy"}:
            return
        try:
            from agent_server.session_event_bus import session_event_bus

            session_event_bus.publish(
                event_type,
                {
                    "sessionId": session_id,
                    "session": session.model_dump(mode="json", by_alias=True),
                },
            )
        except Exception:  # noqa: BLE001
            pass

    def list_events(
        self,
        session_id: str,
        *,
        after_sequence: int = 0,
        exclude_types: tuple[str, ...] = (),
        skip_settled_deltas: bool = False,
    ) -> list[EventEnvelope]:
        """Events after a cursor, oldest first.

        ``skip_settled_deltas`` drops the streamed token chunks of runs that
        already ended. A client catching up only needs the final message; one
        chat was replaying 65,000 chunks on every first open.
        """
        sql = "SELECT * FROM events WHERE session_id = ? AND sequence > ?"
        params: list[Any] = [session_id, after_sequence]
        if exclude_types:
            sql += f" AND type NOT IN ({','.join('?' * len(exclude_types))})"
            params.extend(exclude_types)
        if skip_settled_deltas:
            sql += f"""
                AND NOT (
                    type = 'assistant.delta'
                    AND run_id IN (
                        SELECT run_id FROM events
                        WHERE session_id = ?
                          AND run_id IS NOT NULL
                          AND type IN ({','.join('?' * len(RUN_END_TYPES))})
                    )
                )
            """
            params.append(session_id)
            params.extend(RUN_END_TYPES)
        sql += " ORDER BY sequence ASC"
        with self._connect() as connection:
            rows = connection.execute(sql, params).fetchall()
        return [
            EventEnvelope(
                id=row["id"],
                session_id=row["session_id"],
                run_id=row["run_id"],
                sequence=row["sequence"],
                timestamp=datetime.fromisoformat(row["timestamp"]),
                type=row["type"],
                payload=json.loads(row["payload"]),
            )
            for row in rows
        ]

    def resume_sequence(self, session_id: str) -> int:
        """Cursor for a client that has no cursor of its own for this chat.

        Everything before the latest run is already served by the history
        endpoints, so a live stream starts just before that run instead of
        replaying the whole chat.
        """
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT sequence FROM events
                WHERE session_id = ? AND type = 'run.started'
                ORDER BY sequence DESC
                LIMIT 1
                """,
                (session_id,),
            ).fetchone()
        return max(0, int(row["sequence"]) - 1) if row else 0

    def clear_events(self, session_id: str) -> int:
        with self._write_lock, self._connect() as connection:
            cursor = connection.execute(
                "DELETE FROM events WHERE session_id = ?",
                (session_id,),
            )
        return int(cursor.rowcount)
