"""Grok plan: only the email and plan name are read from the CLI's login file."""

import base64
import json

from agent.grok_subscription import identity_from_auth, parse_models


def _jwt(claims: dict) -> str:
    body = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
    return f"{'h' * 20}.{body}.{'s' * 20}"


def test_identity_reads_email_and_plan_from_an_id_token() -> None:
    raw = {
        "access_token": "secret-access",
        "refresh_token": "secret-refresh",
        "id_token": _jwt({"email": "person@example.com", "subscription_tier": "Super"}),
    }
    found = identity_from_auth(raw)
    assert found == {"email": "person@example.com", "plan": "super"}
    assert "secret" not in json.dumps(found)


def test_identity_reads_plain_fields_and_tolerates_missing_ones() -> None:
    assert identity_from_auth({"user": {"email": "a@b.co", "plan": "Premium"}}) == {
        "email": "a@b.co",
        "plan": "premium",
    }
    assert identity_from_auth({"access_token": "opaque"}) == {"email": None, "plan": None}


def test_parse_models_reads_the_cli_list() -> None:
    text = """Default model: grok-4.6

Available models:
  * grok-4.6 (default)
  - grok-4.5
"""
    assert parse_models(text) == ["grok-4.6", "grok-4.5"]
    assert parse_models("You are not authenticated.\n") == []
