import { ChevronRight, Loader, Square } from 'lucide-react'
import { useState } from 'react'

import { TerminalToolChip } from '@/components/agents/coding/TerminalToolChip'
import { describeTool } from '@/lib/tool-activity'
import { cn } from '@/lib/utils'

export type TranscriptTool = {
  id: string
  runId: string | null
  messageId: string | null
  name: string
  status: 'pending' | 'completed' | 'error'
  args?: unknown
  result?: unknown
  images?: string[]
  startedAt: string
  endedAt?: string
  durationSeconds?: number
}

function formatToolPayload(value: unknown) {
  if (value == null) return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

export function formatToolExecutionTime(
  startedAt?: string,
  endedAt?: string,
  durationSeconds?: number
) {
  if (typeof durationSeconds === 'number' && Number.isFinite(durationSeconds)) {
    if (durationSeconds < 1) return '<1s'
    if (durationSeconds < 10) return `${durationSeconds.toFixed(1)}s`
    if (durationSeconds < 60) return `${Math.round(durationSeconds)}s`
    const minutes = Math.floor(durationSeconds / 60)
    const seconds = Math.round(durationSeconds % 60)
    return `${minutes}m ${seconds}s`
  }
  if (!startedAt || !endedAt) return null
  const elapsedMs = Date.parse(endedAt) - Date.parse(startedAt)
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return null
  if (elapsedMs < 1000) return '<1s'
  const totalSeconds = elapsedMs / 1000
  if (totalSeconds < 10) return `${totalSeconds.toFixed(1)}s`
  if (totalSeconds < 60) return `${Math.round(totalSeconds)}s`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = Math.round(totalSeconds % 60)
  return `${minutes}m ${seconds}s`
}

/** Added and removed line counts, green and red. */
export function LineCounts({
  added,
  removed,
  className
}: {
  added: number
  removed: number
  className?: string
}) {
  if (!added && !removed) return null
  return (
    <span className={cn('shrink-0 tabular-nums', className)}>
      {added ? <span className="text-emerald-600 dark:text-emerald-400">+{added}</span> : null}
      {added && removed ? ' ' : null}
      {removed ? <span className="text-red-600 dark:text-red-400">-{removed}</span> : null}
    </span>
  )
}

/**
 * One line per tool call: "Read repo.py L1-131", "Edited routes.py +12 -3".
 * Clicking it opens the arguments and the output.
 */
export function ToolCard({
  tool,
  isRunning = false,
  onStop,
  onOpenFile,
  sessionId
}: {
  tool: TranscriptTool
  isRunning?: boolean
  onStop?: () => void
  /** Opens the file a read or edit touched. */
  onOpenFile?: (path: string) => void
  sessionId?: string | null
}) {
  const [open, setOpen] = useState(false)
  const activity = describeTool(tool)
  if (activity.kind === 'run') {
    return (
      <div className="text-[13px] leading-5">
        <div className="flex min-w-0 items-center gap-1.5">
          <TerminalToolChip tool={tool} sessionId={sessionId} />
          {tool.status === 'error' ? (
            <span className="shrink-0 text-xs text-red-500">Failed</span>
          ) : null}
          {tool.status === 'pending' && isRunning && onStop ? (
            <button
              type="button"
              className="border-border/70 bg-background/80 text-muted-foreground hover:bg-destructive/10 hover:text-destructive inline-flex h-5 items-center gap-1 rounded-sm border px-1.5 text-[10px] font-medium"
              onClick={onStop}
            >
              Stop
            </button>
          ) : null}
        </div>
      </div>
    )
  }
  const executionTime = formatToolExecutionTime(
    tool.startedAt,
    tool.endedAt,
    tool.durationSeconds
  )
  const argsText = formatToolPayload(tool.args)
  const resultText = formatToolPayload(tool.result)
  const hasArgs = Boolean(argsText.trim())
  const hasResult = Boolean(resultText.trim())
  const pending = tool.status === 'pending'

  return (
    <div className="text-[13px] leading-5">
      <div className="group/tool flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(current => !current)}
          className="text-muted-foreground hover:text-foreground flex min-w-0 items-center gap-1.5 text-left"
        >
          <ChevronRight
            className={cn(
              'size-3 shrink-0 opacity-0 transition-transform group-hover/tool:opacity-70',
              open && 'rotate-90 opacity-70'
            )}
          />
          <span className={cn('shrink-0', pending && 'text-foreground animate-pulse')}>
            {activity.verb}
          </span>
          {activity.path && onOpenFile ? (
            <span
              role="link"
              tabIndex={0}
              title={activity.path}
              className="text-foreground/90 min-w-0 truncate font-medium hover:underline"
              onClick={event => {
                event.stopPropagation()
                onOpenFile(activity.path as string)
              }}
              onKeyDown={event => {
                if (event.key !== 'Enter') return
                event.stopPropagation()
                onOpenFile(activity.path as string)
              }}
            >
              {activity.target}
            </span>
          ) : (
            <span
              title={activity.path ?? undefined}
              className="text-foreground/90 min-w-0 truncate font-medium"
            >
              {activity.target}
            </span>
          )}
          {activity.detail ? (
            <span className="text-muted-foreground/80 shrink-0">{activity.detail}</span>
          ) : null}
          <LineCounts added={activity.added} removed={activity.removed} />
        </button>
        <span className="flex-1" />
        {pending ? (
          <Loader className="text-muted-foreground size-3 shrink-0 animate-spin [animation-duration:1.8s]" />
        ) : tool.status === 'error' ? (
          <span className="shrink-0 text-xs text-red-500">Failed</span>
        ) : null}
        {!pending && executionTime ? (
          <span className="text-muted-foreground/60 shrink-0 text-xs tabular-nums opacity-0 group-hover/tool:opacity-100">
            {executionTime}
          </span>
        ) : null}
        {pending && isRunning && onStop ? (
          <button
            type="button"
            className="border-border/70 bg-background/80 text-muted-foreground hover:bg-destructive/10 hover:text-destructive inline-flex h-5 items-center gap-1 rounded-sm border px-1.5 text-[10px] font-medium"
            onClick={onStop}
          >
            <Square className="h-2.5 w-2.5 fill-current" />
            <span>Stop</span>
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="mt-1 ml-[18px] space-y-1">
          <p className="text-muted-foreground/70 font-mono text-[11px]">{tool.name}</p>
          {hasArgs ? (
            <pre className="border-border/40 bg-muted/30 text-muted-foreground max-h-32 overflow-auto rounded-md border px-2 py-1.5 font-mono text-xs whitespace-pre-wrap">
              {argsText}
            </pre>
          ) : null}
          {hasResult ? (
            <pre className="border-border/40 bg-muted/30 text-muted-foreground max-h-64 overflow-auto rounded-md border px-2 py-1.5 font-mono text-xs whitespace-pre-wrap">
              {resultText}
            </pre>
          ) : null}
          {!hasArgs && !hasResult ? (
            <p className="text-muted-foreground text-xs">
              {pending ? 'Running…' : 'No output.'}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
