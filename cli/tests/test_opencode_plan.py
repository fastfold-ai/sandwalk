"""OpenCode free-plan helpers. No CLI and no secrets."""

from agent.opencode_plan import reply_text, signed_in_text


def test_signed_in_text_sees_the_opencode_credential():
    sample = """
┌  Credentials
●  OpenCode api
└  1 credentials
"""
    assert signed_in_text(sample) is True
    assert signed_in_text("┌  Environment\n●  Amazon Bedrock\n") is False


def test_reply_text_joins_json_text_parts():
    raw = '\n'.join(
        [
            '{"type":"tool"}',
            '{"part":{"type":"text","text":"hello "}}',
            '{"part":{"type":"text","text":"there"}}',
        ]
    )
    assert reply_text(raw) == "hello there"


def test_reply_text_replaces_an_expired_key_dump():
    raw = '{"error":{"code":"api_key_expired","message":"This API key has expired."}}'
    assert "Create a new key" in reply_text(raw)
    assert "api_key_expired" not in reply_text(raw)
