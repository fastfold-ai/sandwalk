import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentSession } from '@sandwalk/agent-ui-core'
import { ChevronDown, Folder, GitBranch } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover'

export function ThreadDetails({
  client,
  session,
  onOpenDiff
}: {
  client: LocalAgentClient
  session: AgentSession
  onOpenDiff: () => void
}) {
  const [open, setOpen] = useState(false)
  const [branch, setBranch] = useState(session.branch || '')
  const [dirtyCount, setDirtyCount] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [agent, setAgent] = useState(session.driver || '')
  const rootRef = useRef<HTMLDivElement>(null)

  const refresh = () => {
    client
      .gitStatus(session.id)
      .then(status => {
        setBranch(status.branch || '')
        setDirtyCount(status.files.length)
        setError(null)
      })
      .catch(() => {
        setBranch('')
        setDirtyCount(0)
      })
  }

  useEffect(() => {
    setOpen(false)
    setAgent(session.driver || '')
    refresh()
  }, [client, session.id, session.driver])

  // A modal menu can leave the window blocked if dismiss never fires.
  // This panel is non-modal, and these listeners close it even if the
  // popover misses the outside click.
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onPointer = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (rootRef.current?.contains(target)) return
      if (
        target instanceof Element &&
        target.closest('[data-thread-details-menu]')
      ) {
        return
      }
      setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer, true)
    }
  }, [open])

  const bind = (driver: string, workspaceMode: 'local' | 'worktree') => {
    void client
      .bindCodingDriver(session.id, {
        driver,
        runtimeMode: 'auto-accept-edits',
        workspaceMode
      })
      .then(() => setAgent(driver))
      .catch(err =>
        setError(err instanceof Error ? err.message : 'Could not start agent')
      )
  }

  // A folder that is not a git checkout has no branch to show. The menu
  // stays for a chat bound to a coding agent, which it also controls.
  if (!branch && !session.driver) return null

  return (
    <div ref={rootRef} className="min-w-0">
      <Popover modal={false} open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-expanded={open}
            aria-label="Thread details"
            className="text-muted-foreground hover:text-foreground inline-flex max-w-[16rem] items-center gap-1.5 rounded-md px-1 py-1 text-xs"
          >
            <GitBranch className="size-3.5 shrink-0" />
            <span className="truncate font-medium">{branch || 'Local'}</span>
            {dirtyCount ? (
              <span className="text-foreground">+{dirtyCount}</span>
            ) : null}
            <ChevronDown className="size-3.5 shrink-0 opacity-70" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          side="top"
          sideOffset={8}
          data-thread-details-menu=""
          className="w-72 p-1"
          onOpenAutoFocus={event => event.preventDefault()}
          onFocusOutside={event => event.preventDefault()}
        >
          <p className="px-2 py-1.5 text-xs text-muted-foreground">Thread</p>
          <div className="flex items-center gap-2 px-2 py-1.5 text-sm">
            <Folder className="size-3.5 text-muted-foreground" />
            <span className="truncate">
              {session.worktreePath ? 'New worktree' : 'Current checkout'}
            </span>
          </div>
          <div className="flex items-center gap-2 px-2 py-1.5 text-sm">
            <GitBranch className="size-3.5 text-muted-foreground" />
            <span className="truncate">{branch || 'Not a git repository'}</span>
          </div>
          <button
            type="button"
            className="hover:bg-muted flex w-full items-center rounded-sm px-2 py-1.5 text-left text-sm"
            onClick={() => {
              setOpen(false)
              onOpenDiff()
            }}
          >
            Changes
            <span className="text-muted-foreground ml-auto text-xs">
              {dirtyCount ? `${dirtyCount} files` : 'Clean'}
            </span>
          </button>
          <div className="bg-muted -mx-1 my-1 h-px" />
          <p className="px-2 py-1.5 text-xs text-muted-foreground">Agent</p>
          <MenuRow
            label="Codex"
            active={agent === 'codex'}
            onClick={() => bind('codex', 'local')}
          />
          <MenuRow
            label="Claude"
            active={agent === 'claude'}
            onClick={() => bind('claude', 'local')}
          />
          <MenuRow
            label="New worktree"
            onClick={() => bind(agent || 'codex', 'worktree')}
          />
          <MenuRow
            label="Coding profile"
            onClick={() => {
              void client.updateRuntimeSettings({ workProfile: 'coding' })
            }}
          />
          <MenuRow
            label="Science profile"
            onClick={() => {
              void client.updateRuntimeSettings({ workProfile: 'science' })
            }}
          />
          <MenuRow
            label="Create private GitHub repo"
            onClick={() => {
              const folder = session.worktreePath || session.workspacePath
              const name = folder?.split('/').filter(Boolean).pop()
              if (!folder || !name) {
                setError('This chat has no folder to publish.')
                return
              }
              void client
                .createGitHubRepo(name, folder, true)
                .then(() => setError(null))
                .catch(err =>
                  setError(err instanceof Error ? err.message : 'Could not create the repository')
                )
            }}
          />
          <div className="bg-muted -mx-1 my-1 h-px" />
          <button
            type="button"
            className="hover:bg-muted flex w-full items-center rounded-sm px-2 py-1.5 text-left text-sm"
            onClick={() => {
              setOpen(false)
              onOpenDiff()
            }}
          >
            Commit or push…
            <span className="text-muted-foreground ml-auto text-xs">
              in Changes
            </span>
          </button>
          {error ? (
            <p className="text-destructive px-2 py-1 text-[11px]">{error}</p>
          ) : null}
        </PopoverContent>
      </Popover>
    </div>
  )
}

function MenuRow({
  label,
  active,
  onClick
}: {
  label: string
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="hover:bg-muted flex w-full items-center rounded-sm px-2 py-1.5 text-left text-sm"
      onClick={onClick}
    >
      {label}
      {active ? <span className="ml-auto text-xs">On</span> : null}
    </button>
  )
}
