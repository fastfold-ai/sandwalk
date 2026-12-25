"""SQLite persistence for repositories (local folders used by coding chats)."""

from __future__ import annotations

import sqlite3
import uuid
from datetime import datetime
from pathlib import Path

from agent_server.models.repositories import Repository
from agent_server.store.util import utc_now


def _repository(row: sqlite3.Row) -> Repository:
    return Repository(
        id=row["id"],
        name=row["name"],
        path=row["path"],
        created_at=datetime.fromisoformat(row["created_at"]),
        last_used_at=datetime.fromisoformat(row["last_used_at"]),
    )


class RepositoryMixin:
    def list_repositories(self) -> list[Repository]:
        with self._connect() as connection:  # type: ignore[attr-defined]
            rows = connection.execute(
                "SELECT * FROM repositories ORDER BY last_used_at DESC, name ASC"
            ).fetchall()
        return [_repository(row) for row in rows]

    def get_repository(self, repository_id: str) -> Repository | None:
        with self._connect() as connection:  # type: ignore[attr-defined]
            row = connection.execute(
                "SELECT * FROM repositories WHERE id = ?", (repository_id,)
            ).fetchone()
        return _repository(row) if row else None

    def upsert_repository(self, path: str) -> Repository:
        """Register a folder, or mark an already known one as just used."""
        now = utc_now().isoformat()
        with self._write_lock, self._connect() as connection:  # type: ignore[attr-defined]
            row = connection.execute(
                "SELECT * FROM repositories WHERE path = ?", (path,)
            ).fetchone()
            if row is not None:
                connection.execute(
                    "UPDATE repositories SET last_used_at = ? WHERE id = ?",
                    (now, row["id"]),
                )
                repository_id = row["id"]
            else:
                repository_id = str(uuid.uuid4())
                connection.execute(
                    """
                    INSERT INTO repositories(id, name, path, created_at, last_used_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (repository_id, Path(path).name or path, path, now, now),
                )
            saved = connection.execute(
                "SELECT * FROM repositories WHERE id = ?", (repository_id,)
            ).fetchone()
        return _repository(saved)

    def delete_repository(self, repository_id: str) -> bool:
        with self._write_lock, self._connect() as connection:  # type: ignore[attr-defined]
            cursor = connection.execute(
                "DELETE FROM repositories WHERE id = ?", (repository_id,)
            )
        return cursor.rowcount > 0
