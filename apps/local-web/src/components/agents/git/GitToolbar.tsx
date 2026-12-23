import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentSession } from '@sandwalk/agent-ui-core'
import { useEffect, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

export function GitToolbar({
  client,
  session,
  onOpenDiff
}: {
  client: LocalAgentClient
  session: AgentSession
  onOpenDiff: () => void
}) {
  const [branch, setBranch] = useState(session.branch || '')
  const [dirty, setDirty] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState<string | null>(null)

  const refresh = () => {
    client
      .gitStatus(session.id)
      .then(status => {
        setBranch(status.branch || '')
        setDirty(status.dirty)
      })
      .catch(() => undefined)
  }

  useEffect(() => {
    refresh()
  }, [client, session.id])

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-3 py-1.5 text-xs">
      <Badge>{branch || 'no branch'}</Badge>
      {dirty ? <Badge tone="warn">Uncommitted</Badge> : <Badge tone="good">Clean</Badge>}
      {session.worktreePath ? <Badge>Worktree</Badge> : null}
      <Button size="sm" variant="ghost" onClick={onOpenDiff}>
        Diff
      </Button>
      <input
        className="h-7 min-w-40 flex-1 rounded-md border border-input bg-transparent px-2"
        placeholder="Commit message"
        value={message}
        onChange={event => setMessage(event.target.value)}
      />
      <Button
        size="sm"
        variant="outline"
        disabled={!message.trim()}
        onClick={() => {
          setError(null)
          client
            .gitCommit(session.id, message.trim())
            .then(() => {
              setMessage('')
              refresh()
            })
            .catch(err => setError(err instanceof Error ? err.message : 'Commit failed'))
        }}
      >
        Commit
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setError(null)
          client.gitPush(session.id).catch(err => setError(err instanceof Error ? err.message : 'Push failed'))
        }}
      >
        Push
      </Button>
      {error ? <span className="text-destructive">{error}</span> : null}
    </div>
  )
}
