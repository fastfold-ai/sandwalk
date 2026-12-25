import type { AgentSession } from '@sandwalk/agent-ui-core'
import { Loader, ShieldAlert } from 'lucide-react'

export function SessionStatusIcon({ status }: { status: AgentSession['status'] }) {
  if (status === 'awaiting_approval') {
    return (
      <ShieldAlert
        className="size-3.5 shrink-0 text-amber-500"
        aria-label="Awaiting approval"
      />
    )
  }
  if (status === 'running') {
    return (
      <Loader
        className="text-muted-foreground/80 size-3.5 shrink-0 animate-spin"
        aria-hidden
      />
    )
  }
  if (status === 'error') {
    return (
      <span className="border-destructive size-3.5 shrink-0 rounded-full border" />
    )
  }
  if (status === 'interrupted') {
    return (
      <span className="size-3.5 shrink-0 rounded-full border border-amber-500" />
    )
  }
  // Idle is the common case, so it gets the quietest mark: a small dot in
  // the same box as the other icons, which keeps titles aligned.
  return (
    <span
      data-status-dot=""
      className="grid size-3.5 shrink-0 place-items-center"
      aria-hidden
    >
      <span className="bg-muted-foreground/45 size-1.5 rounded-full" />
    </span>
  )
}
