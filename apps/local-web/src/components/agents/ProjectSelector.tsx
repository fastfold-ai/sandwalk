import type { AgentProject } from '@sandwalk/agent-ui-core'
import { Check, ChevronDown, Loader, Plus, RefreshCw, Search } from 'lucide-react'
import { type UIEvent, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover'
import { relativeTime } from '@/lib/sessions'
import { cn } from '@/lib/utils'

import { ProjectMark } from './ProjectMark'

const SHOW_BENCH_PROJECTS_KEY = 'sandwalk.projects.showBench'
const PROJECT_PAGE_SIZE = 20

function isBenchProject(project: AgentProject): boolean {
  if (project.name.trim().toLowerCase().startsWith('bench ·')) return true
  return /sandwalk-bench/i.test(project.description || '')
}

function readShowBenchProjects(): boolean {
  try {
    return localStorage.getItem(SHOW_BENCH_PROJECTS_KEY) === '1'
  } catch {
    return false
  }
}

function writeShowBenchProjects(value: boolean) {
  try {
    localStorage.setItem(SHOW_BENCH_PROJECTS_KEY, value ? '1' : '0')
  } catch {
    // ignore quota / private mode
  }
}

export function ProjectSelector({
  projects,
  value,
  onSelectAll,
  onSelectProject,
  onNewProject,
  onRefresh
}: {
  projects: AgentProject[]
  value: string | null
  onSelectAll: () => void
  onSelectProject: (projectId: string) => void
  onNewProject: () => void
  onRefresh?: () => void | Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [showBench, setShowBench] = useState(readShowBenchProjects)
  const [visibleCount, setVisibleCount] = useState(PROJECT_PAGE_SIZE)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const close = () => {
    setOpen(false)
    setQuery('')
  }

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const onPointer = (event: Event) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (triggerRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      close()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('mousedown', onPointer, true)
    window.addEventListener('click', onPointer, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('mousedown', onPointer, true)
      window.removeEventListener('click', onPointer, true)
    }
  }, [open])

  const active = useMemo(
    () => projects.find(project => project.id === value) || null,
    [projects, value]
  )

  const benchCount = useMemo(
    () => projects.filter(isBenchProject).length,
    [projects]
  )

  const ordered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const rows = [...projects]
      .filter(project => {
        if (showBench || project.id === value) return true
        return !isBenchProject(project)
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
        return (
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        )
      })
    if (!needle) return rows
    return rows.filter(
      project =>
        project.name.toLowerCase().includes(needle) ||
        (project.description || '').toLowerCase().includes(needle)
    )
  }, [projects, query, showBench, value])

  useEffect(() => {
    setVisibleCount(PROJECT_PAGE_SIZE)
  }, [query, showBench, open])

  const visible = ordered.slice(0, visibleCount)
  const hasMore = visibleCount < ordered.length

  const label = active?.name || 'All'

  const refresh = async () => {
    if (!onRefresh || refreshing) return
    setRefreshing(true)
    try {
      await onRefresh()
    } finally {
      setRefreshing(false)
    }
  }

  const onListScroll = (event: UIEvent<HTMLDivElement>) => {
    if (!hasMore) return
    const target = event.currentTarget
    const remaining =
      target.scrollHeight - target.scrollTop - target.clientHeight
    if (remaining > 48) return
    setVisibleCount(current =>
      Math.min(current + PROJECT_PAGE_SIZE, ordered.length)
    )
  }

  return (
    <Popover
      modal={false}
      open={open}
      onOpenChange={next => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          className="hover:bg-muted/50 inline-flex min-w-0 max-w-[11rem] items-center gap-1 rounded-md px-1.5 py-1 text-left text-sm font-medium"
          aria-label="Select project"
          aria-expanded={open}
          onClick={event => {
            event.preventDefault()
            setOpen(current => {
              if (current) setQuery('')
              return !current
            })
          }}
        >
          {active ? (
            <ProjectMark
              icon={active.icon}
              color={active.color}
              className="size-5"
              iconClassName="size-3"
            />
          ) : null}
          <span className="truncate">{label}</span>
          <ChevronDown className="text-muted-foreground size-3.5 shrink-0" />
        </button>
      </PopoverTrigger>
      {open
        ? createPortal(
            <button
              type="button"
              aria-label="Close project menu"
              className="fixed inset-0 z-[80] cursor-default bg-transparent"
              onPointerDown={close}
              onClick={close}
            />,
            document.body
          )
        : null}
      <PopoverContent
        ref={menuRef}
        align="start"
        sideOffset={6}
        className="z-[90] w-72 p-0"
        data-project-selector-menu=""
        onOpenAutoFocus={event => event.preventDefault()}
        onCloseAutoFocus={event => event.preventDefault()}
        // The composer takes focus back after a click. Radix reads that as
        // focus leaving the menu and closes it before it paints. Dismissal
        // is handled by the backdrop and the window listeners above.
        onFocusOutside={event => event.preventDefault()}
        onInteractOutside={event => event.preventDefault()}
      >
        <div className="flex items-center gap-1.5 border-b px-2 py-1.5">
          <Search className="text-muted-foreground size-3.5 shrink-0" />
          <Input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search projects…"
            className="h-8 border-0 px-0 shadow-none focus-visible:ring-0"
          />
          {onRefresh ? (
            <button
              type="button"
              title="Refresh projects"
              aria-label="Refresh projects"
              className="text-muted-foreground hover:text-foreground hover:bg-muted inline-flex size-7 shrink-0 items-center justify-center rounded-md"
              onClick={() => void refresh()}
            >
              {refreshing ? (
                <Loader className="size-3.5 animate-spin" />
              ) : (
                <RefreshCw className="size-3.5" />
              )}
            </button>
          ) : null}
        </div>

        <div className="p-1.5">
          <button
            type="button"
            className={cn(
              'hover:bg-muted flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm',
              value === null && 'bg-muted'
            )}
            onClick={() => {
              close()
              onSelectAll()
            }}
          >
            All
          </button>

          {benchCount > 0 ? (
            <button
              type="button"
              className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm"
              onClick={() => {
                const next = !showBench
                setShowBench(next)
                writeShowBenchProjects(next)
              }}
            >
              <span className="min-w-0 flex-1 truncate">
                Show bench ({benchCount})
              </span>
              <Check
                className={cn(
                  'size-3.5 shrink-0',
                  showBench ? 'opacity-100' : 'opacity-0'
                )}
              />
            </button>
          ) : null}

          {ordered.length > 0 ? (
            <>
              <div className="bg-muted -mx-1.5 my-1 h-px" />
              <div
                className={cn(
                  'overflow-y-auto',
                  ordered.length > 6 ? 'h-64' : 'max-h-64'
                )}
                onScroll={onListScroll}
              >
                {visible.map(project => (
                  <button
                    key={project.id}
                    type="button"
                    className={cn(
                      'hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-2 text-left',
                      value === project.id && 'bg-muted'
                    )}
                    onClick={() => {
                      close()
                      onSelectProject(project.id)
                    }}
                  >
                    <ProjectMark
                      icon={project.icon}
                      color={project.color}
                      className="size-6"
                      iconClassName="size-3"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {project.name}
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                      {relativeTime(project.updatedAt)}
                    </span>
                  </button>
                ))}
                {hasMore ? (
                  <p className="text-muted-foreground px-2 py-2 text-center text-[11px]">
                    Scroll for more ({visible.length} of {ordered.length})
                  </p>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <div className="bg-muted -mx-1.5 my-1 h-px" />
              <p className="text-muted-foreground px-2 py-3 text-xs">
                {query.trim()
                  ? 'No projects match your search.'
                  : showBench || benchCount === 0
                    ? 'No projects yet.'
                    : 'No non-bench projects. Enable “Show bench” above.'}
              </p>
            </>
          )}

          <div className="bg-muted -mx-1.5 my-1 h-px" />
          <button
            type="button"
            className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm"
            onClick={() => {
              close()
              onNewProject()
            }}
          >
            <Plus className="size-3.5" />
            New project
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
