import type {
  GitCommitSummary,
  LocalAgentClient
} from '@sandwalk/agent-local-client'
import {
  ChevronsDownUp,
  ChevronsUpDown,
  GitBranch,
  RefreshCw,
  X
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { LineCounts } from '@/components/agents/ToolCard'
import { EmptyState } from '@/components/ui/empty-state'
import { type DiffFile, diffTotals, parseDiffFiles } from '@/lib/diff-lines'
import { cn } from '@/lib/utils'

import { DiffCommitBar } from './DiffCommitBar'
import { FileSection, IconButton } from './DiffFileSection'
import { type DiffScopeId, DiffScopeMenu } from './DiffScopeMenu'

const EMPTY_DETAIL: Record<DiffScopeId, string> = {
  'latest-turn':
    'Changes from the last reply show up here once the agent has answered.',
  uncommitted: 'Edits in this checkout will show up here.',
  staged: 'Files added with git add show up here.',
  unstaged: 'Edits that are not staged yet show up here.',
  all: 'Nothing changed on this branch since it left its base.',
  commits: 'Pick one or more commits to see what they changed.'
}

/**
 * The Changes panel: what changed, by scope, file by file, with the commit
 * box under it. Clicking a diff line quotes it into the composer.
 */
export function DiffPanel({
  client,
  sessionId,
  onQuote,
  onClose,
  onOpenFile,
  onAddLineRef
}: {
  client: LocalAgentClient
  sessionId: string
  onQuote?: (text: string) => void
  onClose?: () => void
  onOpenFile?: (path: string) => void
  onAddLineRef?: (path: string, line: number) => void
}) {
  const [scope, setScope] = useState<DiffScopeId>('uncommitted')
  const [commits, setCommits] = useState<GitCommitSummary[]>([])
  // Commits whose combined diff is shown. Starts as every commit.
  const [selectedCommits, setSelectedCommits] = useState<string[]>([])
  const [diff, setDiff] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [branch, setBranch] = useState<string | null>(null)
  const [dirtyCount, setDirtyCount] = useState(0)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [selected, setSelected] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const commitsLoaded = useRef(false)
  const [commitsLoading, setCommitsLoading] = useState(true)

  useEffect(() => {
    commitsLoaded.current = false
    setSelectedCommits([])
  }, [sessionId])

  const reload = useCallback(() => setReloadKey(key => key + 1), [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    const loadDiff = async () => {
      // The commit list feeds the scope menu in every scope.
      const list = await client
        .gitCommits(sessionId)
        .catch(() => ({ commits: [] }))
      if (cancelled) return { diff: '' }
      setCommits(list.commits)
      setCommitsLoading(false)
      if (scope !== 'commits') return client.gitDiff(sessionId, scope)
      setCommits(list.commits)
      // Keep the picks that still exist; a fresh list starts with all picked.
      const known = new Set(list.commits.map(commit => commit.sha))
      const kept = selectedCommits.filter(sha => known.has(sha))
      const picks = kept.length || commitsLoaded.current ? kept : [...known]
      commitsLoaded.current = true
      if (picks.join() !== selectedCommits.join()) setSelectedCommits(picks)
      return client.gitCommitsDiff(sessionId, picks)
    }
    Promise.all([loadDiff(), client.gitStatus(sessionId).catch(() => null)])
      .then(([result, status]) => {
        if (cancelled) return
        setDiff(result.diff || '')
        if (status) {
          setBranch(status.branch)
          setDirtyCount(status.files.length)
        }
      })
      .catch(err => {
        if (!cancelled) {
          setDiff('')
          setError(
            err instanceof Error ? err.message : 'Could not load changes'
          )
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [client, sessionId, scope, reloadKey, selectedCommits])

  const files = useMemo(() => parseDiffFiles(diff), [diff])
  const totals = useMemo(() => diffTotals(files), [files])
  // Rows start closed. A branch diff can list hundreds of files, and opening
  // every hunk at once freezes the panel. Keys include the index because a
  // gapped commit pick can show the same path more than once.
  const sectionId = (file: DiffFile, index: number) => `${index}:${file.path}`
  const allCollapsed =
    files.length > 0 &&
    files.every((file, index) => collapsed[sectionId(file, index)] !== false)

  return (
    <aside className="sandwalk-glass-panel bg-card border-border relative z-20 mb-1.5 mr-1.5 flex h-[calc(100%-6px)] w-[calc(100%-6px)] min-w-0 flex-col rounded-lg border">
      {/* No clipping here: the scope menu and its commit list open past the panel edge. */}
      <header className="border-border/60 relative z-10 flex h-9 shrink-0 items-center gap-1 rounded-t-lg border-b px-2">
        <DiffScopeMenu
          scope={scope}
          commits={commits}
          selected={selectedCommits}
          onScope={setScope}
          onSelected={setSelectedCommits}
          commitsLoading={commitsLoading}
          onOpen={() => {
            setCommitsLoading(true)
            client
              .gitCommits(sessionId)
              .then(list => setCommits(list.commits))
              .catch(() => undefined)
              .finally(() => setCommitsLoading(false))
          }}
        />
        {files.length ? (
          <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs">
            <span>
              {files.length} {files.length === 1 ? 'file' : 'files'}
            </span>
            <LineCounts added={totals.added} removed={totals.removed} />
          </span>
        ) : null}
        <span className="flex-1" />
        {branch ? (
          <span className="text-muted-foreground hidden items-center gap-1 text-xs sm:inline-flex">
            <GitBranch className="size-3" />
            <span className="max-w-28 truncate">{branch}</span>
          </span>
        ) : null}
        {files.length ? (
          <IconButton
            label={allCollapsed ? 'Expand all files' : 'Collapse all files'}
            onClick={() =>
              setCollapsed(
                Object.fromEntries(
                  files.map((file, index) => [
                    sectionId(file, index),
                    !allCollapsed
                  ])
                )
              )
            }
          >
            {allCollapsed ? (
              <ChevronsUpDown className="size-3.5" />
            ) : (
              <ChevronsDownUp className="size-3.5" />
            )}
          </IconButton>
        ) : null}
        <IconButton label="Refresh changes" onClick={reload}>
          <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
        </IconButton>
        {onClose ? (
          <IconButton label="Close changes" onClick={onClose}>
            <X className="size-3.5" />
          </IconButton>
        ) : null}
      </header>

      {error ? (
        <p className="text-destructive px-3 py-2 text-xs">{error}</p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-auto">
        {files.length ? (
          files.map((file, index) => {
            const id = sectionId(file, index)
            return (
              <FileSection
                key={id}
                file={file}
                collapsed={collapsed[id] !== false}
                selected={selected}
                onToggle={() =>
                  setCollapsed(current => ({
                    ...current,
                    [id]: current[id] === false
                  }))
                }
                onPickLine={(key, text) => {
                  setSelected(key)
                  onQuote?.(text)
                }}
                onOpenFile={onOpenFile}
                onAddLineRef={onAddLineRef}
              />
            )
          })
        ) : !loading && !error ? (
          <EmptyState title="No changes" detail={EMPTY_DETAIL[scope]} />
        ) : null}
      </div>

      <div className="overflow-hidden rounded-b-lg">
        <DiffCommitBar
          client={client}
          sessionId={sessionId}
          branch={branch}
          dirtyCount={dirtyCount}
          onCommitted={reload}
        />
      </div>
    </aside>
  )
}
