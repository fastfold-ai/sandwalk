"""Point Claude, Cursor, and Antigravity at Sandwalk's enabled skills.

Each link targets the skill folder Sandwalk already installed. Updating or
removing the skill updates what those CLIs read. Their own skills are left
alone. Grok has no skill folder; it uses the xAI API.
"""

from __future__ import annotations

from pathlib import Path

from agent import skills as _skills
from agent.skills.remove import _disabled_skill_names


def _enabled_skill_dirs() -> dict[str, Path]:
    found: dict[str, Path] = {}
    for root in (_skills.NPX_SKILLS_DIR, _skills.GLOBAL_SKILLS_DIR):
        if not root.exists():
            continue
        for child in root.iterdir():
            if child.is_dir() and (child / "SKILL.md").is_file():
                found[child.name] = child
    disabled = _disabled_skill_names()
    return {name: path for name, path in found.items() if name not in disabled}


def _link(link: Path, target: Path) -> None:
    link.parent.mkdir(parents=True, exist_ok=True)
    if link.is_symlink() or link.exists():
        if link.is_symlink() and link.resolve() == target.resolve():
            return
        if not link.is_symlink():
            return
        link.unlink()
    link.symlink_to(target, target_is_directory=True)


def _owned_link(link: Path) -> bool:
    if not link.is_symlink():
        return False
    try:
        target = link.resolve()
    except OSError:
        return False
    roots = []
    for root in (_skills.GLOBAL_SKILLS_DIR, _skills.NPX_SKILLS_DIR):
        try:
            roots.append(root.resolve())
        except OSError:
            continue
    return any(root == target or root in target.parents for root in roots)


def _sync_folder(folder: Path, skills: dict[str, Path], *, prefix: str = "") -> None:
    """Refresh links inside one CLI skill directory. ``prefix`` marks ours."""
    folder.mkdir(parents=True, exist_ok=True)
    wanted = {f"{prefix}{name}": path for name, path in skills.items()}
    for child in list(folder.iterdir()):
        if child.name in wanted:
            continue
        if prefix:
            if child.name.startswith(prefix) and _owned_link(child):
                child.unlink()
        elif _owned_link(child):
            child.unlink()
    for name, target in wanted.items():
        _link(folder / name, target)


def sync_plan_cli_skills(home: Path | None = None) -> dict[str, int]:
    """Link enabled Sandwalk skills into the CLIs that read SKILL.md folders."""
    skills = _enabled_skill_dirs()
    home = home or Path.home()
    _sync_folder(home / ".claude" / "skills" / "sandwalk", skills)
    _sync_folder(home / ".cursor" / "skills", skills, prefix="sandwalk-")
    _sync_folder(home / ".gemini" / "config" / "skills", skills)
    return {"linked": len(skills)}
