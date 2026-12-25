import type { TerminalSession } from '@sandwalk/agent-ui-core'
import { SquareTerminal } from 'lucide-react'

import { requestOpenAgentTerminal } from '@/lib/agent-terminals'
import { cn } from '@/lib/utils'

/** Compact chip above the composer while this chat has agent terminals. */
export function AgentTerminalsChip({
  sessionId,
  terminals,
  className
}: {
  sessionId: string
  terminals: TerminalSession[]
  className?: string
}) {
  if (terminals.length === 0) return null
  const running = terminals.some(terminal => terminal.status === 'running')
  const label =
    terminals.length === 1
      ? terminals[0]?.title || '1 Terminal'
      : `${terminals.length} Terminals`
  return (
    <button
      type="button"
      data-agent-terminals-chip=""
      onClick={() =>
        requestOpenAgentTerminal({
          sessionId,
          terminalId: terminals[0]?.id || ''
        })
      }
      className={cn(
        'border-border/70 bg-background hover:bg-muted inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs',
        className
      )}
    >
      <SquareTerminal className="size-3.5" />
      <span>{label}</span>
      {running ? (
        <span className="bg-foreground/70 size-1.5 animate-pulse rounded-full" />
      ) : null}
    </button>
  )
}
