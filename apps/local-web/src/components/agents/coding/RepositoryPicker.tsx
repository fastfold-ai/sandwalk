import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentRepository } from '@sandwalk/agent-ui-core'
import {
  Check,
  ChevronDown,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Plus,
  Search,
  X
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover'
import { normalizeAppError } from '@/lib/app-error'
import { isLocalBackendUrl, readStoredBackendUrl } from '@/lib/backend-url'
import { isTauri, pickDirectory } from '@/lib/desktop'
import { cn } from '@/lib/utils'

const NONE_LABEL = 'Start from scratch'

function looksLikePath(text: string): boolean {
  return /^(~|\/|[A-Za-z]:[\\/])/.test(text)
}

function looksLikeGitUrl(text: string): boolean {
  return /^(https?:\/\/|ssh:\/\/|git:\/\/|[\w.-]+@[\w.-]+:)\S+$/.test(text)
}

function shortPath(path: string): string {
  return path.replace(/^\/(Users|home)\/[^/]+/, '~')
}

/**
 * Picks the folder a new chat works in. "Start from scratch" keeps the
 * default: a private workspace folder made for that chat.
 */
export function RepositoryPicker({
  client,
  value,
  onChange
}: {
  client: LocalAgentClient
  value: AgentRepository | null
  onChange: (repository: AgentRepository | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [repositories, setRepositories] = useState<AgentRepository[]>([])
  const [githubRepos, setGithubRepos] = useState<
    Array<{ fullName: string; cloneUrl: string; private: boolean }>
  >([])
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    client
      .listRepositories()
      .then(setRepositories)
      .catch(() => setRepositories([]))
    if (typeof client.githubRepos === 'function') {
      client
        .githubRepos()
        .then(result => setGithubRepos(result.repos))
        .catch(() => setGithubRepos([]))
    }
  }, [client])

  useEffect(() => {
    if (open) load()
  }, [load, open])

  const needle = query.trim().toLowerCase()
  const filtered = useMemo(() => {
    if (!needle) return repositories
    return repositories.filter(
      repository =>
        repository.name.toLowerCase().includes(needle) ||
        repository.path.toLowerCase().includes(needle)
    )
  }, [needle, repositories])

  const close = () => {
    setOpen(false)
    setQuery('')
  }

  const add = async (path: string) => {
    if (busy) return
    setBusy(true)
    try {
      onChange(await client.addRepository(path))
      close()
    } catch (error) {
      toast.error(
        normalizeAppError(error, { fallbackTitle: 'Could not open folder' })
          .detail
      )
    } finally {
      setBusy(false)
    }
  }

  const clone = async (url: string) => {
    if (busy) return
    setBusy(true)
    try {
      onChange(await client.cloneRepository(url))
      close()
    } catch (error) {
      toast.error(
        normalizeAppError(error, { fallbackTitle: 'Could not clone' }).detail
      )
    } finally {
      setBusy(false)
    }
  }

  const browse = async () => {
    const picked = await pickDirectory()
    if (picked) await add(picked)
  }

  const remove = async (repository: AgentRepository) => {
    try {
      await client.removeRepository(repository.id)
      setRepositories(current =>
        current.filter(item => item.id !== repository.id)
      )
      if (value?.id === repository.id) onChange(null)
    } catch (error) {
      toast.error(normalizeAppError(error).detail)
    }
  }

  const typedPath = looksLikePath(query.trim()) ? query.trim() : null
  const typedUrl = looksLikeGitUrl(query.trim()) ? query.trim() : null
  // The native dialog browses this computer. In a window connected to
  // another machine the folder must be typed, since it lives over there.
  const canBrowse = isTauri() && isLocalBackendUrl(readStoredBackendUrl())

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
          aria-label="Repository"
          className="text-muted-foreground hover:text-foreground inline-flex max-w-[16rem] items-center gap-1.5 rounded-md px-1 py-1 text-sm"
        >
          {value ? (
            <Folder className="size-3.5 shrink-0" />
          ) : (
            <Plus className="size-3.5 shrink-0" />
          )}
          <span className="truncate font-medium">
            {value?.name || NONE_LABEL}
          </span>
          <ChevronDown className="size-3.5 shrink-0 opacity-70" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-96 gap-0 p-0" sideOffset={8}>
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <Search className="text-muted-foreground size-3.5 shrink-0" />
          <Input
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key !== 'Enter') return
              if (typedUrl) {
                event.preventDefault()
                void clone(typedUrl)
              } else if (typedPath) {
                event.preventDefault()
                void add(typedPath)
              }
            }}
            placeholder="Search, or paste a folder path or git URL…"
            className="h-8 border-0 px-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="max-h-72 overflow-y-auto p-1.5">
          <div className="text-muted-foreground px-2 py-1 text-[11px] font-medium">
            Recents
          </div>
          {!needle ? (
            <button
              type="button"
              className={cn(
                'hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm',
                value === null && 'bg-muted'
              )}
              onClick={() => {
                onChange(null)
                close()
              }}
            >
              <Plus className="text-muted-foreground size-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{NONE_LABEL}</span>
              {value === null ? <Check className="size-3.5 shrink-0" /> : null}
            </button>
          ) : null}
          {filtered.map(repository => (
            <div
              key={repository.id}
              className={cn(
                'group/repo hover:bg-muted flex w-full items-center rounded-md text-sm',
                value?.id === repository.id && 'bg-muted'
              )}
            >
              <button
                type="button"
                disabled={!repository.exists || busy}
                title={repository.path}
                className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left disabled:opacity-50"
                onClick={() => void add(repository.path)}
              >
                <Folder className="text-muted-foreground size-3.5 shrink-0" />
                <span className="shrink-0 truncate">{repository.name}</span>
                <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
                  {repository.exists
                    ? shortPath(repository.path)
                    : 'Folder is missing'}
                </span>
                {value?.id === repository.id ? (
                  <Check className="size-3.5 shrink-0" />
                ) : null}
              </button>
              <button
                type="button"
                aria-label={`Remove ${repository.name} from the list`}
                title="Remove from the list. The folder is not deleted."
                className="text-muted-foreground hover:text-foreground mr-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md opacity-0 focus-visible:opacity-100 group-hover/repo:opacity-100"
                onClick={() => void remove(repository)}
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
          {needle && filtered.length === 0 && !typedPath && !typedUrl ? (
            <p className="text-muted-foreground px-2 py-3 text-xs">
              No repositories match. Paste a folder path to add one, or a git
              URL to clone it.
            </p>
          ) : null}
          {githubRepos.length ? (
            <>
              <div className="text-muted-foreground px-2 py-1 text-[11px] font-medium">
                GitHub
              </div>
              {githubRepos
                .filter(repo => !needle || repo.fullName.toLowerCase().includes(needle))
                .slice(0, 8)
                .map(repo => (
                  <button
                    key={repo.fullName}
                    type="button"
                    disabled={busy}
                    className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm disabled:opacity-60"
                    onClick={() => void clone(repo.cloneUrl)}
                  >
                    <GitBranch className="text-muted-foreground size-3.5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{repo.fullName}</span>
                  </button>
                ))}
            </>
          ) : null}
          {typedUrl ? (
            <button
              type="button"
              disabled={busy}
              className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm disabled:opacity-60"
              onClick={() => void clone(typedUrl)}
            >
              <GitBranch className="text-muted-foreground size-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                {busy ? 'Cloning…' : `Clone ${typedUrl}`}
              </span>
            </button>
          ) : null}
          {typedPath ? (
            <button
              type="button"
              disabled={busy}
              className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm"
              onClick={() => void add(typedPath)}
            >
              <FolderPlus className="text-muted-foreground size-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                Add folder {typedPath}
              </span>
            </button>
          ) : null}
        </div>
        {canBrowse ? (
          <div className="border-t p-1.5">
            <button
              type="button"
              disabled={busy}
              className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm"
              onClick={() => void browse()}
            >
              <FolderOpen className="size-3.5" />
              Open folder…
            </button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
