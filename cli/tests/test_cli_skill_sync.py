"""Enabled Sandwalk skills are linked into Claude, Cursor, and Antigravity."""

from pathlib import Path

from agent.skills import cli_sync


def test_sync_links_enabled_skills_and_drops_removed_ones(tmp_path: Path, monkeypatch) -> None:
    skills = tmp_path / "sandwalk-skills"
    skill = skills / "analyze-fasta"
    skill.mkdir(parents=True)
    (skill / "SKILL.md").write_text("---\nname: analyze-fasta\n---\n", encoding="utf-8")
    monkeypatch.setattr(cli_sync._skills, "GLOBAL_SKILLS_DIR", skills)
    monkeypatch.setattr(cli_sync._skills, "NPX_SKILLS_DIR", tmp_path / "npx")
    monkeypatch.setattr(cli_sync, "_disabled_skill_names", lambda: set())

    home = tmp_path / "home"
    assert cli_sync.sync_plan_cli_skills(home) == {"linked": 1}
    claude = home / ".claude" / "skills" / "sandwalk" / "analyze-fasta"
    cursor = home / ".cursor" / "skills" / "sandwalk-analyze-fasta"
    google = home / ".gemini" / "config" / "skills" / "analyze-fasta"
    assert claude.is_symlink() and claude.resolve() == skill.resolve()
    assert cursor.is_symlink() and cursor.resolve() == skill.resolve()
    assert google.is_symlink() and google.resolve() == skill.resolve()

    skill.rename(skills / "kept-aside")
    (skills / "kept-aside").rename(skill)
    # Removing the skill directory and syncing again drops only our links.
    for child in skills.iterdir():
        if child.is_dir():
            for item in child.iterdir():
                item.unlink()
            child.rmdir()
    assert cli_sync.sync_plan_cli_skills(home) == {"linked": 0}
    assert not claude.exists()
    assert not cursor.exists()
    assert not google.exists()
