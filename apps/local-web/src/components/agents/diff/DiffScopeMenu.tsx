import type { GitCommitSummary } from '@sandwalk/agent-local-client'
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileDiff,
  GitCommitHorizontal,
  GitCompareArrows,
  Layers,
  Minus,
  Plus,
  SquareStack
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { LineCounts } from '@/components/agents/ToolCard'
import { cn } from '@/lib/utils'

export type DiffScopeId =
  | 'latest-turn'
  | 'uncommitted'
  | 'staged'
  | 'unstaged'
  | 'all'
  | 'commits'

export const DIFF_SCOPES: Array<{
  id: DiffScopeId
  label: string
  icon: typeof FileDiff
}> = [
  { id: 'latest-turn', label: 'Last agent turn', icon: GitCompareArrows },
  { id: 'uncommitted', label: 'Uncommitted', icon: FileDiff },
  { id: 'staged', label: 'Staged', icon: Plus },
  { id: 'unstaged', label: 'Unstaged', icon: Minus },
  { id: 'all', label: 'All changes on branch', icon: Layers },
  { id: 'commits', label: 'Commits', icon: GitCommitHorizontal }
]

export function scopeLabel(scope: DiffScopeId): string {
  return DIFF_SCOPES.find(item => item.id === scope)?.label ?? scope
}

// Width of the commit list (w-80) plus its gap.
const COMMIT_LIST_WIDTH_PX = 328

const ROW =
  'hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm'

function Box({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-4 shrink-0 items-center justify-center rounded-[4px] border',
        checked
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-muted-foreground/40'
      )}
    >
      {checked ? <Check className="size-3" /> : null}
    </span>
  )
}

/**
 * Picks what the Changes panel shows. Solid background, so the diff under it
 * never shows through. Commits opens a list on hover where every commit, or
 * only some, can be picked.
 */
export function DiffScopeMenu({
  scope,
  commits,
  selected,
  onScope,
  onSelected,
  onOpen,
  commitsLoading = false
}: {
  scope: DiffScopeId
  commits: GitCommitSummary[]
  /** Commit shas shown when the scope is commits. */
  selected: string[]
  onScope: (scope: DiffScopeId) => void
  onSelected: (shas: string[]) => void
  /** Called when the menu opens, so the commit list can be refreshed. */
  onOpen?: () => void
  commitsLoading?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [commitsOpen, setCommitsOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const commitsRowRef = useRef<HTMLButtonElement>(null)
  // The Changes panel sits at the right edge, so the commit list opens on
  // the left of the menu unless the window is too narrow for that.
  const [flip, setFlip] = useState(true)
  const openCommits = () => {
    const rect = menuRef.current?.getBoundingClientRect()
    if (rect) setFlip(rect.left >= COMMIT_LIST_WIDTH_PX)
    setCommitsOpen(true)
  }

  // The menus render on the page, not inside the panel: the panel and the
  // chat column each clip or cover what sticks out of them.
  const [anchor, setAnchor] = useState<{ top: number; left: number; right: number } | null>(null)
  const [rowTop, setRowTop] = useState(0)
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const rect = rootRef.current?.getBoundingClientRect()
      if (rect) setAnchor({ top: rect.bottom + 4, left: rect.left, right: rect.right })
      setRowTop(commitsRowRef.current?.offsetTop ?? 0)
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open, commitsOpen])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const allSelected = commits.length > 0 && selected.length === commits.length
  const totals = commits.reduce(
    (sum, commit) => ({
      added: sum.added + commit.added,
      removed: sum.removed + commit.removed
    }),
    { added: 0, removed: 0 }
  )
  const toggle = (sha: string) =>
    onSelected(
      selected.includes(sha)
        ? selected.filter(item => item !== sha)
        : [...selected, sha]
    )
  const ScopeIcon = DIFF_SCOPES.find(item => item.id === scope)?.icon ?? SquareStack

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Changes scope"
        onClick={() => {
          if (!open) onOpen?.()
          setOpen(current => !current)
          setCommitsOpen(false)
        }}
        className="hover:bg-muted inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium"
      >
        <ScopeIcon className="text-muted-foreground size-3.5" />
        {scope === 'commits' && !allSelected && selected.length
          ? `${selected.length} ${selected.length === 1 ? 'commit' : 'commits'}`
          : scopeLabel(scope)}
        <ChevronDown className="text-muted-foreground size-3" />
      </button>
      {open && anchor ? createPortal(
        <div
          ref={menuRef}
          role="menu"
          data-diff-scope-menu=""
          style={{ position: 'fixed', top: anchor.top, left: anchor.left }}
          className="bg-popover text-popover-foreground border-border z-[80] w-60 rounded-lg border p-1 shadow-lg"
        >
          {DIFF_SCOPES.map(item => {
            const Icon = item.icon
            if (item.id === 'commits') {
              return (
                <button
                  key={item.id}
                  ref={commitsRowRef}
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={commitsOpen}
                  onMouseEnter={openCommits}
                  onFocus={openCommits}
                  onClick={() => {
                    openCommits()
                    if (scope !== 'commits') {
                      onScope('commits')
                      onSelected(commits.map(commit => commit.sha))
                    }
                  }}
                  className={cn(ROW, commitsOpen && 'bg-muted')}
                >
                  <Icon className="text-muted-foreground size-4 shrink-0" />
                  <span className="flex-1">{item.label}</span>
                  {scope === 'commits' ? <Check className="size-3.5" /> : null}
                  <ChevronRight className="text-muted-foreground size-3.5" />
                </button>
              )
            }
            return (
              <button
                key={item.id}
                type="button"
                role="menuitemradio"
                aria-checked={scope === item.id}
                onMouseEnter={() => setCommitsOpen(false)}
                onClick={() => {
                  onScope(item.id)
                  setOpen(false)
                }}
                className={ROW}
              >
                <Icon className="text-muted-foreground size-4 shrink-0" />
                <span className="flex-1">{item.label}</span>
                {scope === item.id ? <Check className="size-3.5" /> : null}
              </button>
            )
          })}
          {commitsOpen ? (
            <div
              role="menu"
              aria-label="Commits"
              // Level with the Commits row, so the pointer can cross into it.
              style={{ top: rowTop }}
              className={cn(
                'bg-popover text-popover-foreground border-border absolute z-50 max-h-96 w-80 overflow-y-auto rounded-lg border p-1 shadow-lg',
                flip ? 'right-full mr-1' : 'left-full ml-1'
              )}
            >
              {commitsLoading && commits.length === 0 ? (
                <p className="text-muted-foreground px-2 py-2 text-xs">Loading commits…</p>
              ) : commits.length === 0 ? (
                <p className="text-muted-foreground px-2 py-2 text-xs">
                  No commits on this branch since it left its base.
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={allSelected}
                    className={ROW}
                    onClick={() => {
                      onScope('commits')
                      onSelected(allSelected ? [] : commits.map(commit => commit.sha))
                    }}
                  >
                    <Box checked={allSelected} />
                    <span className="flex-1 font-medium">All commits</span>
                    <LineCounts added={totals.added} removed={totals.removed} />
                  </button>
                  <div className="bg-border -mx-1 my-1 h-px" />
                  {commits.map(commit => (
                    <button
                      key={commit.sha}
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={selected.includes(commit.sha)}
                      title={commit.subject}
                      className={ROW}
                      onClick={() => {
                        onScope('commits')
                        toggle(commit.sha)
                      }}
                    >
                      <Box checked={selected.includes(commit.sha)} />
                      <span className="min-w-0 flex-1 truncate">{commit.subject}</span>
                      <LineCounts added={commit.added} removed={commit.removed} />
                    </button>
                  ))}
                </>
              )}
            </div>
          ) : null}
        </div>,
        document.body
      ) : null}
    </div>
  )
}
