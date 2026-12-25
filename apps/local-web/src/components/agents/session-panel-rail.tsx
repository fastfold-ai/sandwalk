import {
  File,
  GitCompare,
  Globe2,
  Plus,
  SquareTerminal
} from 'lucide-react'
import type { ReactNode } from 'react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export type PanelSurface = 'files' | 'preview' | 'diff' | 'browser'

/**
 * Right-edge panel switcher. Lives inside the chat column, so it never
 * slides under the files panel. The plus menu follows the T3 "Open a surface"
 * pattern, using the same glass menu as the rest of Sandwalk.
 */
export function SessionPanelRail({
  filesOpen,
  previewOpen,
  diffOpen,
  codingEnabled,
  onToggleFiles,
  onTogglePreview,
  onOpenTerminal,
  onOpenDiff
}: {
  filesOpen: boolean
  previewOpen: boolean
  diffOpen?: boolean
  codingEnabled?: boolean
  onToggleFiles: () => void
  onTogglePreview: () => void
  onOpenTerminal?: () => void
  onOpenDiff?: () => void
}) {
  return (
    <div className="sandwalk-glass-menu pointer-events-auto absolute right-2 top-2 z-20 flex flex-col items-center gap-px rounded-lg border border-border/70 bg-background/80 p-0.5 shadow-sm">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Open a surface"
            title="Open a surface"
            className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-6 items-center justify-center rounded-md"
          >
            <Plus className="size-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            Open a surface
          </DropdownMenuLabel>
          <DropdownMenuItem onSelect={onTogglePreview}>
            <Globe2 />
            Browser
            <DropdownMenuShortcut>B</DropdownMenuShortcut>
          </DropdownMenuItem>
          {onOpenTerminal ? (
            <DropdownMenuItem onSelect={onOpenTerminal}>
              <SquareTerminal />
              Terminal
              <DropdownMenuShortcut>T</DropdownMenuShortcut>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={onToggleFiles}>
            <File />
            Files
            <DropdownMenuShortcut>F</DropdownMenuShortcut>
          </DropdownMenuItem>
          {codingEnabled && onOpenDiff ? (
            <DropdownMenuItem onSelect={onOpenDiff}>
              <GitCompare />
              Diff
              <DropdownMenuShortcut>D</DropdownMenuShortcut>
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <RailButton
        label={previewOpen ? 'Hide browser' : 'Browser'}
        pressed={previewOpen}
        onClick={onTogglePreview}
      >
        <Globe2 className="size-3.5" />
      </RailButton>
      {onOpenTerminal ? (
        <RailButton label="Split with terminal" onClick={onOpenTerminal}>
          <SquareTerminal className="size-3.5" />
        </RailButton>
      ) : null}
      <RailButton
        label={filesOpen ? 'Hide files' : 'Files'}
        pressed={filesOpen}
        onClick={onToggleFiles}
      >
        <File className="size-3.5" />
      </RailButton>
      {codingEnabled && onOpenDiff ? (
        <RailButton
          label={diffOpen ? 'Hide diff' : 'Diff'}
          pressed={diffOpen}
          onClick={onOpenDiff}
        >
          <GitCompare className="size-3.5" />
        </RailButton>
      ) : null}
    </div>
  )
}

function RailButton({
  label,
  pressed,
  onClick,
  children
}: {
  label: string
  pressed?: boolean
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        'text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-6 items-center justify-center rounded-md',
        pressed && 'bg-muted text-foreground'
      )}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
