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
| Diff panel + line quote | done | `coding-features.test.ts` | |
| Browser panel + server list | partial | | iframe preview; Tauri webview later |
| GitHub clone/repo/PR | partial | | Needs a GitHub token |
| Coding profile | pending | | |
| Evidence bundle | in progress | | |

## How to try it

```bash
# API from this worktree, with the flag on
SANDWALK_CODING_FEATURES=1 PORT=8788 scripts/dev-api.sh
```

Use a separate port so the main checkout's Tauri session on 8787 stays up.
