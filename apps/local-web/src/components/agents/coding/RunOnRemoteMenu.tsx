import type { SshHost } from '@sandwalk/agent-ui-core'
import { Info, MonitorUp, Search, SquareTerminal } from 'lucide-react'

import { Input } from '@/components/ui/input'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from '@/components/ui/tooltip'

export function hostTarget(host: SshHost): string {
  return host.user ? `${host.user}@${host.host}` : host.host
}

/** Submenu of the machine picker: saved SSH hosts and "Connect via SSH". */
export function RunOnRemoteMenu({
  hosts,
  anyHosts,
  query,
  continuing,
  rowClassName,
  onQueryChange,
  onConnect
}: {
  /** Hosts that match the search. */
  hosts: SshHost[]
  /** False when no host is saved at all, whatever the search says. */
  anyHosts: boolean
  query: string
  /** True when an existing chat is being sent to the machine. */
  continuing: boolean
  rowClassName: string
  onQueryChange: (query: string) => void
  onConnect: (sshTarget?: string) => void
}) {
  return (
    <>
      <div className="flex items-center gap-2 px-2 py-1">
        <Search className="text-muted-foreground size-3.5 shrink-0" />
        <Input
          value={query}
          onChange={event => onQueryChange(event.target.value)}
          placeholder="Search remote machines…"
          className="h-7 border-0 px-0 shadow-none focus-visible:ring-0"
        />
        {/* The explanation is read once, so it sits behind an icon and
            leaves the list of machines as the whole menu. */}
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="How a remote machine works"
                className="text-muted-foreground hover:text-foreground inline-flex size-6 shrink-0 items-center justify-center rounded-md"
              >
                <Info className="size-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent
              side="top"
              align="end"
              className="z-[100] max-w-[17rem] leading-relaxed"
            >
              {continuing ? (
                <ul className="list-disc space-y-1 pl-3.5">
                  <li>Sends this chat there and opens a window on it.</li>
                  <li>
                    A git repository is cloned from origin, with your unpushed
                    commits and edits.
                  </li>
                  <li>Git-ignored files such as .env stay on this computer.</li>
                </ul>
              ) : (
                <ul className="list-disc space-y-1 pl-3.5">
                  <li>Opens a window on that machine.</li>
                  <li>
                    Chats and repositories live there, so a folder on this
                    computer is not available.
                  </li>
                  <li>
                    Paste a git URL in the repository picker to clone it there.
                  </li>
                </ul>
              )}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      <div className="max-h-48 overflow-y-auto">
        {hosts.map(host => (
          <button
            key={host.id}
            type="button"
            title={hostTarget(host)}
            className={rowClassName}
            onClick={() => onConnect(hostTarget(host))}
          >
            <MonitorUp className="text-muted-foreground size-3.5 shrink-0" />
            <span className="shrink-0 truncate">{host.alias}</span>
            <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
              {hostTarget(host)}
            </span>
          </button>
        ))}
        {hosts.length === 0 ? (
          <p className="text-muted-foreground px-2 py-2 text-xs">
            {anyHosts ? 'No remote machines match.' : 'No remote machines yet.'}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        className={rowClassName}
        onClick={() => onConnect()}
      >
        <SquareTerminal className="text-muted-foreground size-3.5 shrink-0" />
        Connect via SSH
      </button>
    </>
  )
}
