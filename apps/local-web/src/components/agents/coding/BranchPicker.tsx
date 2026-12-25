import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type {
  AgentRepository,
  AgentRepositoryBranches
} from '@sandwalk/agent-ui-core'
import { Check, ChevronDown, GitBranch, Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover'
import { normalizeAppError } from '@/lib/app-error'
import { cn } from '@/lib/utils'

/**
 * Checks out a branch in the picked repository's folder. This is a real
 * `git switch`: it changes the files on disk, so git refuses when local
 * edits would be overwritten and that message is shown as is.
 */
export function BranchPicker({
  client,
  repository,
  onBranchChange
}: {
  client: LocalAgentClient
  repository: AgentRepository
  onBranchChange: (branch: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [state, setState] = useState<AgentRepositoryBranches | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    client
      .repositoryBranches(repository.id)
      .then(next => {
        if (cancelled) return
        setState(next)
        // The folder may have moved to another branch outside the app.
        if (next.current !== repository.branch) onBranchChange(next.current)
      })
      .catch(() => {
        if (!cancelled) setState(null)
      })
    return () => {
      cancelled = true
    }
    // Reload only when the menu opens or the repository changes, not when
    // the parent passes a new callback or an updated branch name.
  }, [client, open, repository.id])

  const current = state?.current ?? repository.branch
  const name = query.trim()
  const branches = useMemo(() => {
    const all = state?.branches ?? (repository.branch ? [repository.branch] : [])
    if (!name) return all
    return all.filter(branch =>
      branch.toLowerCase().includes(name.toLowerCase())
    )
  }, [name, repository.branch, state])
  const canCreate =
    Boolean(name) && !(state?.branches ?? []).some(branch => branch === name)

  const switchTo = async (branch: string, create: boolean) => {
    if (busy) return
    if (!create && branch === current) {
      setOpen(false)
      setQuery('')
      return
    }
    setBusy(true)
    try {
      const next = await client.switchRepositoryBranch(
        repository.id,
        branch,
        create
      )
      setState(next)
      onBranchChange(next.current)
      setOpen(false)
      setQuery('')
    } catch (error) {
      toast.error(
        normalizeAppError(error, { fallbackTitle: 'Could not switch branch' })
          .detail
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={next => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Branch"
          className="text-muted-foreground hover:text-foreground inline-flex max-w-[14rem] items-center gap-1.5 rounded-md px-1 py-1 text-sm"
        >
          <GitBranch className="size-3.5 shrink-0" />
          <span className="truncate font-medium">{current || 'No branch'}</span>
          <ChevronDown className="size-3.5 shrink-0 opacity-70" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-0 p-0" sideOffset={8}>
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <Search className="text-muted-foreground size-3.5 shrink-0" />
          <Input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search or name a new branch…"
            className="h-8 border-0 px-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="max-h-64 overflow-y-auto p-1.5">
          {branches.map(branch => (
            <button
              key={branch}
              type="button"
              disabled={busy}
              className={cn(
                'hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm',
                branch === current && 'bg-muted'
              )}
              onClick={() => void switchTo(branch, false)}
            >
              <span className="min-w-0 flex-1 truncate">{branch}</span>
              {branch === current ? (
                <Check className="size-3.5 shrink-0" />
              ) : null}
            </button>
          ))}
          {branches.length === 0 && !canCreate ? (
            <p className="text-muted-foreground px-2 py-3 text-xs">
              No branches yet. Make a first commit to create one.
            </p>
          ) : null}
          {canCreate ? (
            <button
              type="button"
              disabled={busy}
              className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm"
              onClick={() => void switchTo(name, true)}
            >
              <Plus className="text-muted-foreground size-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                Create branch {name}
              </span>
            </button>
          ) : null}
        </div>
        {state?.dirty ? (
          <p className="text-muted-foreground border-t px-3 py-2 text-xs">
            This folder has uncommitted changes. They stay in place when you
            switch.
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
