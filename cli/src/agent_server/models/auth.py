from __future__ import annotations

from pydantic import Field

from agent_server.models.base import ApiModel


class AuthStatusResponse(ApiModel):
    auth_enabled: bool = False
    api_key_configured: bool = False
    authenticated: bool = False


class AuthLoginRequest(ApiModel):
    api_key: str = Field(min_length=1)
    remember: bool = False


class AuthSettingsResponse(ApiModel):
    auth_enabled: bool = False
    api_key: str = ""
    api_key_configured: bool = False


class UpdateAuthSettingsRequest(ApiModel):
    api_key: str | None = None
    auth_enabled: bool | None = None


class ChatGPTAccountSummary(ApiModel):
    """One signed-in ChatGPT plan. The active plan is the one model calls use."""

    id: str
    email: str | None = None
    active: bool = False
    plan_usage: bool = False
    plan: str | None = None


class ChatGPTAuthStatus(ApiModel):
    """Sign in with ChatGPT connection state (never includes tokens)."""

    connected: bool = False
    email: str | None = None
    plan_usage: bool = False
    expires_at: float | None = None
    accounts: list[ChatGPTAccountSummary] = Field(default_factory=list)
    pending: bool = False
    continue_url: str | None = None
    continue_state: str | None = None
    login_phase: str = "idle"
    login_detail: str | None = None


class ChatGPTAccountRequest(ApiModel):
    account_id: str = Field(min_length=1)


class ChatGPTAuthStart(ApiModel):
    """Browser authorize URL plus the state the UI polls on."""

    url: str
    state: str
    codex: bool = False
    phase: str = "waiting"
