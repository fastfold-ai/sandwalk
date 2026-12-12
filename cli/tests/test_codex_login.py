import base64
import json

from agent.config import codex_login


def _jwt(claims: dict) -> str:
    payload = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
    return f"header.{payload}.sig"


def test_identity_reads_plan_and_email(tmp_path):
    auth = tmp_path / "auth.json"
    auth.write_text(
        json.dumps(
            {
                "tokens": {
                    "id_token": _jwt(
                        {
                            "email": "a@b.c",
                            "https://api.openai.com/auth": {"chatgpt_plan_type": "plus"},
                        }
                    ),
                    "access_token": "secret-access",
                    "refresh_token": "secret-refresh",
                }
            }
        ),
        encoding="utf-8",
    )
    ident = codex_login.identity(auth)
    assert ident == {"email": "a@b.c", "plan": "plus"}
    assert "secret" not in str(ident)
