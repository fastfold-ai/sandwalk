"""Repositories: local folders a coding chat works in. Not the same as projects."""

from __future__ import annotations

from datetime import datetime

from agent_server.models.base import ApiModel


class Repository(ApiModel):
    id: str
    name: str
    path: str
    # Filled per request from the folder on disk, never stored.
    exists: bool = True
    is_git: bool = False
    branch: str | None = None
    created_at: datetime
    last_used_at: datetime


class RepositoryList(ApiModel):
    data: list[Repository]


class AddRepositoryRequest(ApiModel):
    path: str


class CloneRepositoryRequest(ApiModel):
    url: str
    # Folder to clone into. Defaults to ~/Projects on the server's machine.
    parent: str | None = None


class RepositoryBranches(ApiModel):
    is_git: bool
    current: str | None = None
    dirty: bool = False
    branches: list[str] = []


class SwitchRepositoryBranchRequest(ApiModel):
    name: str
    create: bool = False
