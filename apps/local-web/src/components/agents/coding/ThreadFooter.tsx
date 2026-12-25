import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type {
  AgentSession,
  SessionSandboxStatus
} from '@sandwalk/agent-ui-core'

import { RunOnPicker } from '@/components/agents/coding/RunOnPicker'
import { ThreadDetails } from '@/components/agents/coding/ThreadDetails'
import { cn } from '@/lib/utils'

function folderName(path: string | null | undefined): string | null {
  if (!path) return null
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] ?? null
}

/**
 * Row under the composer of a coding chat: the branch it is on, and the
 * machine it runs on with a menu to continue it somewhere else.
 */
export function ThreadFooter({
  client,
  session,
  provider,
  sandboxStatus,
  sandboxBusy,
  className,
  onOpenDiff,
  onSelectSandbox
}: {
  client: LocalAgentClient
  session: AgentSession
  /** Provider of the model this chat uses. */
  provider: string | null
  sandboxStatus: SessionSandboxStatus | null
  /** True while a sandbox is starting or stopping for this chat. */
  sandboxBusy: boolean
  className?: string
  onOpenDiff: () => void
  onSelectSandbox: (backend: 'builtin' | 'modal') => void | Promise<void>
}) {
  const folder = session.worktreePath || session.workspacePath
  const onModal = session.sandboxBackend === 'modal'
  const status = !onModal
    ? null
    : sandboxBusy || sandboxStatus?.status === 'starting'
      ? 'Starting'
      : sandboxStatus?.status === 'stopping'
        ? 'Stopping'
        : null
  return (
    <div
      data-thread-footer=""
      className={cn('flex min-w-0 items-center gap-2', className)}
    >
      {folder || session.driver ? (
        <ThreadDetails client={client} session={session} onOpenDiff={onOpenDiff} />
      ) : null}
      <RunOnPicker
        client={client}
        value={onModal ? 'modal' : 'local'}
        repositoryName={folderName(folder)}
        provider={provider}
        continueSessionId={session.id}
        status={status}
        side="top"
        triggerClassName="text-xs"
        onChange={next => {
          const backend = next === 'modal' ? 'modal' : 'builtin'
          if (backend === (onModal ? 'modal' : 'builtin')) return
          void onSelectSandbox(backend)
        }}
      />
    </div>
  )
}
