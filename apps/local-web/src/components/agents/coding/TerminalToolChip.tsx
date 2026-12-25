import { SquareTerminal } from 'lucide-react'

import { formatToolExecutionTime, type TranscriptTool } from '@/components/agents/ToolCard'
import {
  requestOpenAgentTerminal,
  terminalIdFromToolResult
} from '@/lib/agent-terminals'
import { describeTool } from '@/lib/tool-activity'
import { cn } from '@/lib/utils'

function Waveform({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden
      className="inline-flex h-3 items-end gap-px"
      data-terminal-wave={active ? 'on' : 'off'}
    >
      {[0, 1, 2, 3, 4].map(index => (
        <span
          key={index}
          className={cn(
            'bg-foreground/55 w-0.5 rounded-full',
            active ? 'animate-pulse' : 'opacity-40'
          )}
          style={{
            height: `${6 + ((index * 3) % 7)}px`,
            animationDelay: `${index * 90}ms`,
            animationDuration: '0.9s'
          }}
        />
      ))}
    </span>
  )
}

/** Animated pill for a shell command, matching a coding-agent terminal chip. */
export function TerminalToolChip({
  tool,
  sessionId
}: {
  tool: TranscriptTool
  sessionId?: string | null
}) {
  const activity = describeTool(tool)
  const pending = tool.status === 'pending'
  const elapsed = formatToolExecutionTime(
    tool.startedAt,
    tool.endedAt,
    tool.durationSeconds
  )
  const terminalId = terminalIdFromToolResult(tool.result)
  const command =
    typeof tool.args === 'object' && tool.args && 'command' in tool.args
      ? String((tool.args as { command?: unknown }).command || '')
      : activity.target

  return (
    <button
      type="button"
      data-terminal-chip=""
      title={command || activity.target}
      onClick={() => {
        if (!sessionId) return
        requestOpenAgentTerminal({
          sessionId,
          terminalId: terminalId || '',
          command
        })
      }}
      className={cn(
        'border-border/70 bg-muted/40 hover:bg-muted inline-flex max-w-full items-center gap-2 rounded-full border px-2.5 py-1 text-left text-xs',
        pending && 'border-foreground/15'
      )}
    >
      <SquareTerminal className="text-muted-foreground size-3.5 shrink-0" />
      <span className="min-w-0 truncate font-medium">
        {activity.target || command || 'Terminal'}
      </span>
      <Waveform active={pending} />
      {pending ? (
        <span className="text-muted-foreground shrink-0 tabular-nums">
          {elapsed || 'Running'}
        </span>
      ) : elapsed ? (
        <span className="text-muted-foreground/70 shrink-0 tabular-nums">
          {elapsed}
        </span>
      ) : null}
    </button>
  )
}
