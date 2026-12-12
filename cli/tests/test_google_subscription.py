"""Google plan status parsing. Tokens are never part of the result."""

from pathlib import Path

from agent.google_subscription import email_from_status, parse_models, write_login_settings


def test_email_from_status_reads_an_address_and_nothing_else() -> None:
    assert email_from_status("Signed in as person@example.com\n") == "person@example.com"
    assert email_from_status("Error: not signed in; run 'agy login' to sign in") is None


def test_parse_models_ignores_the_signed_out_error() -> None:
    assert parse_models("Error: Please sign in to view available models.\n") == []


def test_write_login_settings_records_gemini_enterprise(tmp_path: Path) -> None:
    path = tmp_path / "settings.json"
    write_login_settings(
        enterprise=True,
        project="lab-project",
        location="eu",
        settings_file=path,
    )
    import json

    saved = json.loads(path.read_text(encoding="utf-8"))
    assert saved["enableBusinessLogin"] is True
    assert saved["gcp"] == {"project": "lab-project", "location": "eu"}


def test_parse_models_reads_gemini_ids() -> None:
    text = "Available models\n  gemini-4-neon (default)\n  gemini-4-argon\n"
    assert parse_models(text) == ["gemini-4-neon", "gemini-4-argon"]
