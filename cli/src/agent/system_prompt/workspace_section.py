"""Session-workspace + compute-environment prompt section."""

from __future__ import annotations

from pathlib import Path

from .text_blocks import _compute_environment_section


def _is_git_checkout(workspace: str) -> bool:
    try:
        return (Path(workspace).expanduser() / ".git").exists()
    except OSError:
        return False


def build_workspace_section(
    workspace_path: str | None,
    sandbox_backend: str | None,
    *,
    compact: bool = False,
) -> str:
    """Build the '## Session Workspace' block plus compute environment policy."""
    parts: list[str] = []
    workspace = str(workspace_path or "").strip()
    modal_on = str(sandbox_backend or "").strip().lower() == "modal"
    if workspace:
        parts.append("\n## Session Workspace\n")
        if compact:
            if modal_on:
                parts.append(
                    f"- Host: `{workspace}` · Modal: `/workspace`\n"
                    "- Save all downloads/artifacts under the session tree "
                    "(`artifacts/` / `outputs/`).\n"
                )
            else:
                parts.append(
                    f"- **Path:** `{workspace}`\n"
                    "- Save all downloads/artifacts under this path "
                    f"(prefer `{workspace}/artifacts/`).\n"
                )
        elif modal_on:
            parts.append(
                f"- **Host path (Files panel):** `{workspace}`\n"
                "- **Modal path:** `/workspace` (same tree after sync — use this in "
                "`execute`)\n"
                "- Save **all** downloads, writes, exports, plots, and generated files "
                f"under the session tree (prefer `{workspace}/artifacts/` on host or "
                "`/workspace/artifacts/` in Modal).\n"
                "- Prefer literal absolute host paths in `shell_run` / host tools; "
                "prefer `/workspace/...` inside Modal `execute`.\n"
            )
        else:
            parts.append(
                f"- **Path:** `{workspace}`\n"
                "- This is the dedicated folder for **this chat** (Files panel / file tree).\n"
                "- Save **all** downloads, writes, exports, plots, and generated files under "
                f"this path (prefer `{workspace}/artifacts/` or `{workspace}/outputs/`).\n"
                "- Use this **absolute** path in tool commands. Do not ask where to save; "
                "do not browse `/`, `$HOME`, or `/tmp`. Prefer the literal path over "
                "`$SANDWALK_SESSION_WORKSPACE/...` (an empty var expands to `/artifacts/...`).\n"
            )

    if workspace and modal_on and _is_git_checkout(workspace):
        # The sandbox gets the files, not the repository: `.git` and anything
        # git ignores stay on the host. Say so, or `git` in the sandbox fails
        # with "not a git repository" and the model wastes turns on it.
        parts.append(
            "- This folder is a **git repository** on the host. The Modal copy has "
            "no `.git` and no git-ignored files (`.env`, build output). Run "
            f"`git` with host tools in `{workspace}`, never inside Modal. Files "
            "changed in Modal are copied back to the host after the run.\n"
        )

    if compact:
        backend = "Modal" if modal_on else "Built-in host"
        parts.append(
            f"\n## Compute\n- Sandbox: **{backend}**. Prefer ``run_python`` / "
            "``shell_run``; use sandbox control tools if the user asks.\n"
        )
    else:
        parts.append(_compute_environment_section(sandbox_backend, workspace_path))
    return "".join(parts)
