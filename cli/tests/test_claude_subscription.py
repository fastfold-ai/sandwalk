from agent.claude_subscription import public_account


def test_public_account_keeps_email_and_plan_only():
    account = public_account(
        "default",
        {
            "loggedIn": True,
            "email": "a@b.c",
            "planTier": "pro",
            "authMethod": "claude.ai",
            "accessToken": "secret-token",
        },
    )
    assert account == {
        "id": "default",
        "connected": True,
        "email": "a@b.c",
        "plan": "pro",
        "authMethod": "claude.ai",
    }
    assert "secret-token" not in str(account)


def test_public_account_disconnected():
    account = public_account("extra", {})
    assert account["connected"] is False
    assert account["email"] is None
    assert account["plan"] is None
