# Coding parity checklist

Local branch `coding`. Flag: `SANDWALK_CODING_FEATURES=1`.

| Feature | Status | Tests | Notes |
| --- | --- | --- | --- |
| Feature flag | done | `test_coding_routes_hidden_when_flag_off` | Off by default |
| Driver contract + fake replay | done | `test_fake_driver_replays_turn` | |
| Codex app-server driver | partial | handshake probed locally | Full turn needs a signed-in Codex |
| Claude driver | partial | | Uses `claude -p` stream-json |
| ACP driver | partial | | Needs `SANDWALK_ACP_COMMAND` |
| Git status/commit/push/diff | done | `test_git_status_commit_and_diff` | |
| Worktrees + checkpoints | done | `test_checkpoint_and_worktree` | Hidden refs |
| Repositories + branch picker on a new chat | done | `test_repositories.py`, `DraftRepositoryControls.test.tsx` | Last repository is restored after its folder is verified |
| Repositories section in the sidebar | done | `sidebar-repositories-section.test.tsx` | Chats match by working folder |
| Run on: this machine, Modal sandbox, remote over SSH | done | `RunOnPicker.test.tsx` | SSH opens a window on the remote server; it is not a per-chat target |
| Modal settings inside Run on | done | `RunOnPicker.test.tsx` | Picking Modal keeps the menu open and shows compute, idle and time limit; changes save as the default for new sandboxes. The + menu leaves Sandbox out on a new chat |
| Repository in a Modal sandbox | done | `test_sandbox_sync_repo.py`, `test_sandbox_sync.py` | The sandbox gets a copy without `.git` and git-ignored files; changes copy back after each run; deletions do not; git runs on the host; subscription CLI models do not use the sandbox |
| Edits on this machine reach a running sandbox | done | `test_sandbox_sync_repo.py`, `test_queue_build_more.py` | Before each turn, files changed locally since the last sync are sent to a sandbox kept from an earlier turn. Local deletions are not applied |
| Branch and machine under the composer | done | `ThreadFooter.test.tsx`, `ThreadDetails.test.tsx`, e2e `thread-footer.spec.ts` | Single chats only, not split panes. The branch is hidden for a folder that is not a git checkout |
| Continue on: Modal sandbox | done | `ThreadFooter.test.tsx`, e2e `thread-footer.spec.ts` | Switches the chat's sandbox; `shell.run` and git still run on this machine |
| Continue on: remote machine over SSH | done | `test_continue_on.py`, `ThreadFooter.test.tsx` | Sends messages plus a clone with unpushed commits and uncommitted files as changes. Checked between two local servers and through a live SSH tunnel on this machine. The remote needs this version with coding features on |
| Changes panel + line quote | done | `diff-lines.test.ts` | Scope menu, file rows with +/-, line numbers, collapse, refresh; commit, commit and push, or push from the box under it |
| Tool calls as one-line activity in the chat | done | `tool-activity.test.ts`, `ToolCard.test.tsx` | "Read repo.py L1-131", "Edited routes.py +12 -3", "Ran pytest"; click for arguments and output |
| Agent command terminals | done | `test_agent_command_terminals.py`, `agent-terminals.test.ts` | `shell.run` opens a read-only terminal tab; background `&` keeps the process; transcript chip; select logs to Add to Chat |
| Browser panel (any address) | done | `BrowserPanel.test.tsx`, `NativeWebview.test.tsx`, `browser-panel.test.ts`, Rust `browser_panel::tests` | Desktop: native child webview, so any site loads. Web: iframe, sites that forbid framing do not load. Pages cannot call app commands or reach the app's origin |
| Servers of a chat in the browser | done | `test_preview_servers.py` | Only processes running from the chat's folder; only those can be stopped. Not available in a remote window |
| Sites as pages of the browser | done | `BrowserPanel.test.tsx` | A chat's sites are chips next to its servers; Publish stays on the site page |
| Local links open in the browser panel | done | `ExternalUrlLink.test.tsx` | Cmd/Ctrl-click uses the system browser |
| Browser tabs, screenshot, element picker, agent browser tools, stop button for servers | done | `browser-panel.test.ts`, `BrowserPanel.test.tsx`, `test_preview_servers.py`, `test_preview_tools.py`, e2e `browser-panel.spec.ts` | Tabs, stop, snapshot, and element pick. Agent tools: `preview.open`, `preview.servers`, `preview.snapshot`, `preview.stop` |
| GitHub clone/repo/PR | done | `test_github_routes.py` | Token from saved file, `GH_TOKEN`, or `gh auth token`. Picker lists GitHub repos; Changes can create a PR; thread menu can create a private repo |
| Coding profile | done | `test_coding_profile.py`, `test_coding_cli.py`, `WorkProfileControl.test.tsx` | Default is coding. Set it in Settings → Runtime or Context, or with `sandwalk coding profile`. The agent stays a general helper |
| Evidence bundle | in progress | | |

## How to try it

```bash
# API from this worktree, with the flag on
SANDWALK_CODING_FEATURES=1 PORT=8788 scripts/dev-api.sh
```

Use a separate port so the main checkout's Tauri session on 8787 stays up.
