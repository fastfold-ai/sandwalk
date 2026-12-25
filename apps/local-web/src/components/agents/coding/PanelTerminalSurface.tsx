import type { TerminalSession } from '@sandwalk/agent-ui-core'

import { TerminalPlaceholder } from '@/components/agents/terminal-layer'
import { isAgentTerminal } from '@/lib/agent-terminals'
import { cn } from '@/lib/utils'

/** Terminal surface: one tab per user shell and agent command. */
export function PanelTerminalSurface({
  terminals,
  activeId,
  onSelect
}: {
  terminals: TerminalSession[]
  activeId: string | null
  onSelect: (terminalId: string) => void
}) {
  const active = terminals.find(terminal => terminal.id === activeId) ?? terminals[0]
  const readOnly = isAgentTerminal(active)
  const busy = Boolean(active && active.status === 'running' && readOnly)

  if (!active) {
    return (
      <div className="text-muted-foreground grid h-full place-items-center text-sm">
        No terminal yet.
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {terminals.length > 1 ? (
        <div className="border-border/60 flex h-8 shrink-0 items-center gap-0.5 overflow-x-auto border-b px-1">
          {terminals.map(terminal => (
            <button
              key={terminal.id}
              type="button"
              onClick={() => onSelect(terminal.id)}
              className={cn(
                'inline-flex h-6 max-w-[12rem] items-center truncate rounded-md px-2 text-[11px]',
                terminal.id === active.id
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {terminal.title}
            </button>
          ))}
        </div>
      ) : null}
      {readOnly ? (
        <div
          data-terminal-readonly=""
          className="border-border/60 bg-muted/40 text-muted-foreground flex h-7 shrink-0 items-center border-b px-3 text-[11px]"
        >
          {busy
            ? "Agent is using this terminal. It's read-only."
            : 'Agent terminal. Read-only.'}
        </div>
      ) : null}
      <div className="relative min-h-0 flex-1">
        {terminals.map(terminal => (
          <div
            key={terminal.id}
            className={terminal.id === active.id ? 'h-full' : 'hidden'}
          >
            <TerminalPlaceholder terminalId={terminal.id} />
          </div>
        ))}
      </div>
    </div>
  )
}
