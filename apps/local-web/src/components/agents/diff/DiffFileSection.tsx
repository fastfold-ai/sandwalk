import { Icon } from '@iconify/react'
import { ChevronDown, ChevronRight, ExternalLink, Plus } from 'lucide-react'
import type { ReactNode } from 'react'

import { LineCounts } from '@/components/agents/ToolCard'
import { type DiffFile, splitPath } from '@/lib/diff-lines'
import { getFileIcon } from '@/lib/file-icons'
import { cn } from '@/lib/utils'

const STATUS_LETTER: Record<DiffFile['status'], string> = {
  added: 'A',
  deleted: 'D',
  modified: 'M',
  renamed: 'R'
}

const STATUS_CLASS: Record<DiffFile['status'], string> = {
  added: 'text-emerald-600 dark:text-emerald-400',
  deleted: 'text-red-600 dark:text-red-400',
  modified: 'text-amber-600 dark:text-amber-400',
  renamed: 'text-sky-600 dark:text-sky-400'
}

export function FileSection({
  file,
  collapsed,
  selected,
  onToggle,
  onPickLine,
  onOpenFile,
  onAddLineRef
}: {
  file: DiffFile
  collapsed: boolean
  selected: string | null
  onToggle: () => void
  onPickLine: (key: string, text: string) => void
  onOpenFile?: (path: string) => void
  onAddLineRef?: (path: string, line: number) => void
}) {
  const { dir, name } = splitPath(file.path)
  return (
    <section className="border-border/60 group border-b last:border-b-0">
      <div className="bg-background/95 hover:bg-muted/60 sticky top-0 z-10 flex h-8 w-full items-center gap-1.5 px-2 text-xs backdrop-blur">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggle}
          title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          {collapsed ? (
            <ChevronRight className="text-muted-foreground size-3.5 shrink-0" />
          ) : (
            <ChevronDown className="text-muted-foreground size-3.5 shrink-0" />
          )}
          <Icon icon={getFileIcon(file.path)} className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium">{name}</span>
            {dir ? (
              <span className="text-muted-foreground ml-1.5">{dir}</span>
            ) : null}
          </span>
          {file.binary ? (
            <span className="text-muted-foreground">Binary</span>
          ) : (
            <LineCounts added={file.added} removed={file.removed} />
          )}
          <span
            className={cn(
              'w-3 text-center font-mono text-[11px] font-semibold',
              STATUS_CLASS[file.status]
            )}
            title={file.status}
          >
            {STATUS_LETTER[file.status]}
          </span>
        </button>
        {onOpenFile && file.status !== 'deleted' ? (
          <button
            type="button"
            aria-label={`Open ${file.path}`}
            title="Open file"
            onClick={() => onOpenFile(file.path)}
            className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-6 shrink-0 items-center justify-center rounded-md opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
          >
            <ExternalLink className="size-3.5" />
          </button>
        ) : null}
      </div>
      {collapsed ? null : file.binary ? (
        <p className="text-muted-foreground px-3 py-2 text-xs">
          Binary file not shown.
        </p>
      ) : (
        <div className="overflow-x-auto pb-1 font-mono text-[11px] leading-[18px]">
          {file.hunks.map((hunk, hunkIndex) => (
            <div key={`${file.path}-hunk-${hunkIndex}`}>
              {hunkIndex > 0 || (hunk.lines[0]?.newLine ?? 1) !== 1 ? (
                <div className="text-muted-foreground/70 bg-muted/30 px-3 text-[10px]">
                  {hunk.header}
                </div>
              ) : null}
              {hunk.lines.map((line, index) => {
                const key = `${file.path}:${hunkIndex}:${index}`
                const number = line.kind === 'del' ? line.oldLine : line.newLine
                return (
                  <div
                    key={key}
                    className={cn(
                      'group/line relative flex w-full min-w-max text-left',
                      line.kind === 'add' && 'bg-emerald-500/10',
                      line.kind === 'del' && 'bg-red-500/10',
                      selected === key && 'ring-ring ring-1 ring-inset'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onPickLine(
                          key,
                          `${file.path}:${number ?? ''} ${line.text}`
                        )
                      }
                      className="flex min-w-0 flex-1 text-left"
                    >
                      <span className="text-muted-foreground/60 w-10 shrink-0 select-none pr-2 text-right">
                        {number ?? ''}
                      </span>
                      <span
                        className={cn(
                          'w-3 shrink-0 select-none',
                          line.kind === 'add' &&
                            'text-emerald-600 dark:text-emerald-400',
                          line.kind === 'del' &&
                            'text-red-600 dark:text-red-400'
                        )}
                      >
                        {line.kind === 'add'
                          ? '+'
                          : line.kind === 'del'
                          ? '-'
                          : ' '}
                      </span>
                      <span className="whitespace-pre pr-3">
                        {line.text || ' '}
                      </span>
                    </button>
                    {onAddLineRef && number ? (
                      <button
                        type="button"
                        aria-label={`Add ${file.path} line ${number} to the message`}
                        title={`Add ${file.path} L${number}`}
                        onClick={() => onAddLineRef(file.path, number)}
                        className="bg-primary text-primary-foreground absolute left-6 top-0.5 flex size-4 items-center justify-center rounded-full opacity-0 shadow-sm group-hover/line:opacity-100 focus-visible:opacity-100"
                      >
                        <Plus className="size-3" />
                      </button>
                    ) : null}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export function IconButton({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-6 items-center justify-center rounded-md"
    >
      {children}
    </button>
  )
}
