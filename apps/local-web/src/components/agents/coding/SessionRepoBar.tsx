import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentSession } from '@sandwalk/agent-ui-core'
import { Folder, GitBranch } from 'lucide-react'
import { useEffect, useState } from 'react'

import { useCodingFeatures } from '@/hooks/useCodingFeatures'
import { cn } from '@/lib/utils'

/** Last path segment, used as the repository name in the session chrome. */
export function folderName(path: string | null | undefined): string | null {
  if (!path) return null
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] ?? null
}

/**
 * Repository and branch for the open chat, shown above the transcript.
 * The branch comes from git status, because the session record often
 * stores the folder and leaves `branch` empty.
 */
export function SessionRepoBar({
  client,
  session,
  draftName = null,
  draftBranch = null,
  className
}: {
  client: LocalAgentClient
  session: AgentSession | null
  /** Repository picked for a chat that has not been created yet. */
  draftName?: string | null
  draftBranch?: string | null
  className?: string
}) {
  const enabled = useCodingFeatures(client)
  const folder = session
    ? session.worktreePath || session.workspacePath
    : null
  const name = folderName(folder) || draftName
  const [branch, setBranch] = useState(session?.branch || draftBranch || '')
  const [dirtyCount, setDirtyCount] = useState(0)
  const [ahead, setAhead] = useState(0)
  const [behind, setBehind] = useState(0)

  useEffect(() => {
    setBranch(session?.branch || draftBranch || '')
    setDirtyCount(0)
    setAhead(0)
    setBehind(0)
    if (!enabled || !session?.id) return
    let cancelled = false
    client
      .gitStatus(session.id)
      .then(status => {
        if (cancelled) return
        setBranch(status.branch || session.branch || '')
        setDirtyCount(status.files.length)
        setAhead(status.ahead || 0)
        setBehind(status.behind || 0)
      })
      .catch(() => {
        if (cancelled) return
        setBranch(session.branch || '')
        setDirtyCount(0)
      })
    return () => {
      cancelled = true
    }
  }, [client, draftBranch, enabled, session?.branch, session?.id])

  if (!enabled || !name) return null

  return (
    <div
      data-session-repo-bar=""
      className={cn(
        'text-muted-foreground flex h-8 shrink-0 items-center gap-3 px-3 text-xs',
        className
      )}
    >
      <span className="text-foreground inline-flex min-w-0 items-center gap-1.5 font-medium">
        <Folder className="size-3.5 shrink-0" />
        <span className="truncate">{name}</span>
      </span>
      {branch ? (
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <GitBranch className="size-3.5 shrink-0" />
          <span className="truncate">{branch}</span>
          {dirtyCount ? (
            <span className="text-foreground">+{dirtyCount}</span>
          ) : null}
          {ahead ? <span>↑{ahead}</span> : null}
          {behind ? <span>↓{behind}</span> : null}
        </span>
      ) : null}
      {session?.worktreePath ? <span>Worktree</span> : null}
    </div>
  )
}
