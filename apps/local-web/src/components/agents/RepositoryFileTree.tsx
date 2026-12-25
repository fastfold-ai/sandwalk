import { Icon } from '@iconify/react'
import type { WorkspaceFile } from '@sandwalk/agent-ui-core'
import { ChevronRight, Folder, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import {
  buildFileTree,
  type FileTreeNode,
  filterFileTree
} from '@/components/agents/repository-file-tree'
import { getFileIcon } from '@/lib/file-icons'
import { cn } from '@/lib/utils'

export function RepositoryFileTree({
  files,
  activePath,
  onOpenFile,
  onFileContextMenu
}: {
  files: WorkspaceFile[]
  activePath: string | null
  onOpenFile: (file: WorkspaceFile) => void
  onFileContextMenu?: (file: WorkspaceFile, x: number, y: number) => void
}) {
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const tree = useMemo(
    () => filterFileTree(buildFileTree(files), query),
    [files, query]
  )
  const searching = query.trim().length > 0

  useEffect(() => {
    if (!activePath) return
    const parts = activePath.split('/').filter(Boolean)
    if (parts.length < 2) return
    setExpanded(current => {
      const next = { ...current }
      let changed = false
      for (let index = 1; index < parts.length; index += 1) {
        const folder = parts.slice(0, index).join('/')
        if (!next[folder]) {
          next[folder] = true
          changed = true
        }
      }
      return changed ? next : current
    })
  }, [activePath])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-2 py-2">
        <label className="bg-muted/50 flex h-8 items-center gap-1.5 rounded-md px-2">
          <Search className="text-muted-foreground size-3.5 shrink-0" />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search files"
            aria-label="Search files"
            className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-xs outline-none"
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-1 pb-2">
        {tree.length === 0 ? (
          <p className="text-muted-foreground px-2 py-3 text-xs">
            {searching ? 'No matching files' : 'No files in this repository'}
          </p>
        ) : (
          tree.map(node => (
            <TreeRow
              key={node.path}
              node={node}
              depth={0}
              activePath={activePath}
              expanded={expanded}
              forceOpen={searching}
              onToggle={path =>
                setExpanded(current => ({
                  ...current,
                  [path]: !(current[path] ?? false)
                }))
              }
              onOpenFile={onOpenFile}
              onFileContextMenu={onFileContextMenu}
            />
          ))
        )}
      </div>
    </div>
  )
}

function TreeRow({
  node,
  depth,
  activePath,
  expanded,
  forceOpen,
  onToggle,
  onOpenFile,
  onFileContextMenu
}: {
  node: FileTreeNode
  depth: number
  activePath: string | null
  expanded: Record<string, boolean>
  forceOpen: boolean
  onToggle: (path: string) => void
  onOpenFile: (file: WorkspaceFile) => void
  onFileContextMenu?: (file: WorkspaceFile, x: number, y: number) => void
}) {
  const open = forceOpen || Boolean(expanded[node.path])
  const selected = node.type === 'file' && node.path === activePath
  return (
    <div>
      <button
        type="button"
        className={cn(
          'flex h-7 w-full items-center gap-1 rounded-md pr-2 text-left text-[12px]',
          selected
            ? 'bg-muted text-foreground'
            : 'text-foreground/85 hover:bg-muted/60'
        )}
        style={{ paddingLeft: 6 + depth * 12 }}
        onClick={() => {
          if (node.type === 'directory') onToggle(node.path)
          else
            onOpenFile({
              path: node.path,
              name: node.name,
              type: 'file',
              size: null,
              mtime: null
            })
        }}
        onContextMenu={event => {
          if (!onFileContextMenu) return
          event.preventDefault()
          onFileContextMenu(
            {
              path: node.path,
              name: node.name,
              type: node.type,
              size: null,
              mtime: null
            },
            event.clientX,
            event.clientY
          )
        }}
      >
        {node.type === 'directory' ? (
          <ChevronRight
            className={cn(
              'text-muted-foreground size-3.5 shrink-0 transition-transform',
              open && 'rotate-90'
            )}
          />
        ) : (
          <span className="size-3.5 shrink-0" />
        )}
        {node.type === 'directory' ? (
          <Folder className="text-muted-foreground size-3.5 shrink-0" />
        ) : (
          <Icon icon={getFileIcon(node.name)} className="size-3.5 shrink-0" />
        )}
        <span className="truncate">{node.name}</span>
      </button>
      {node.type === 'directory' && open
        ? node.children.map(child => (
            <TreeRow
              key={child.path}
              node={child}
              depth={depth + 1}
              activePath={activePath}
              expanded={expanded}
              forceOpen={forceOpen}
              onToggle={onToggle}
              onOpenFile={onOpenFile}
              onFileContextMenu={onFileContextMenu}
            />
          ))
        : null}
    </div>
  )
}
