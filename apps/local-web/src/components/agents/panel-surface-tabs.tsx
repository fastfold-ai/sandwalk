import {
  ChevronsLeft,
  ChevronsRight,
  File,
  GitCompare,
  Globe2,
  Plus,
  SquareTerminal,
  X
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export type PanelTab = 'files' | 'changes' | 'browser' | 'terminal'

/** Element in the panel tab row where the Files surface puts its open files. */
export const PANEL_FILE_TABS_SLOT_ID = 'sandwalk-panel-file-tabs'

const TAB_META: Record<
  PanelTab,
  { label: string; icon: typeof File; shortcut?: string }
> = {
  files: { label: 'Files', icon: File, shortcut: '⌘G' },
  changes: { label: 'Changes', icon: GitCompare, shortcut: '⌘E' },
  browser: { label: 'Browser', icon: Globe2 },
  terminal: { label: 'Terminal', icon: SquareTerminal, shortcut: '⌃⇧`' }
}

export function panelTabsFor(codingEnabled: boolean): PanelTab[] {
  return codingEnabled
    ? ['files', 'changes', 'terminal', 'browser']
    : ['files', 'terminal', 'browser']
}

/** Plus menu that opens Files, Changes, Terminal, and Browser as panel tabs. */
export function PanelAddMenu({
  codingEnabled,
  onOpen,
  repositoryName = null,
  align = 'end'
}: {
  codingEnabled: boolean
  onOpen: (tab: PanelTab) => void
  repositoryName?: string | null
  align?: 'start' | 'end'
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Open a panel tab"
          title="Open a panel tab"
          className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-7 items-center justify-center rounded-md"
        >
          <Plus className="size-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-56">
        {repositoryName ? (
          <DropdownMenuLabel className="text-muted-foreground font-normal">
            On {repositoryName}
          </DropdownMenuLabel>
        ) : null}
        {panelTabsFor(codingEnabled).map(tab => {
          const item = TAB_META[tab]
          const Icon = item.icon
          return (
            <DropdownMenuItem key={tab} onSelect={() => onOpen(tab)}>
              <Icon />
              {item.label}
              {item.shortcut ? (
                <DropdownMenuShortcut>{item.shortcut}</DropdownMenuShortcut>
              ) : null}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Tabs across the top of the right panel. Each open surface stays until closed. */
export function PanelSurfaceTabs({
  tabs,
  active,
  codingEnabled,
  repositoryName = null,
  onSelect,
  onCloseTab,
  onOpen,
  onClosePanel
}: {
  tabs: PanelTab[]
  active: PanelTab
  codingEnabled: boolean
  repositoryName?: string | null
  onSelect: (tab: PanelTab) => void
  onCloseTab: (tab: PanelTab) => void
  onOpen: (tab: PanelTab) => void
  onClosePanel: () => void
}) {
  // Open files stay listed on every surface. Picking one from Changes,
  // Terminal, or Browser goes back to Files. The tabs are portaled into the
  // slot, so React events do not reach it; a native listener does.
  const slotRef = useRef<HTMLDivElement | null>(null)
  const filesActive = active === 'files'
  useEffect(() => {
    const slot = slotRef.current
    if (!slot || filesActive) return
    const onClick = (event: MouseEvent) => {
      const target = event.target
      if (
        target instanceof Element &&
        target.closest('[aria-label^="Close"]')
      ) {
        return
      }
      onSelect('files')
    }
    slot.addEventListener('click', onClick, true)
    return () => slot.removeEventListener('click', onClick, true)
  }, [filesActive, onSelect])
  return (
    <div className="border-border/60 flex h-9 shrink-0 items-center gap-0.5 border-b px-1">
      <div className="flex shrink-0 items-center gap-0.5">
        {tabs.map(tab => {
          const item = TAB_META[tab]
          const Icon = item.icon
          const selected = tab === active
          return (
            <div
              key={tab}
              className={cn(
                'flex h-7 shrink-0 items-center rounded-md',
                selected ? 'bg-muted text-foreground' : 'text-muted-foreground'
              )}
            >
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onSelect(tab)}
                className="inline-flex h-7 items-center gap-1.5 px-2 text-xs"
              >
                <Icon className="size-3.5" />
                {item.label}
              </button>
              <button
                type="button"
                aria-label={`Close ${item.label}`}
                onClick={() => onCloseTab(tab)}
                className="hover:text-foreground mr-1 inline-flex size-4 items-center justify-center rounded"
              >
                <X className="size-3" />
              </button>
            </div>
          )
        })}
      </div>
      {/* Open files sit in this row too, so the panel has one tab strip. */}
      <div
        id={PANEL_FILE_TABS_SLOT_ID}
        data-files-active={active === 'files'}
        className="group/slot flex h-full min-w-0 flex-1 items-center"
        ref={slotRef}
      />
      <PanelAddMenu
        codingEnabled={codingEnabled}
        repositoryName={repositoryName}
        onOpen={onOpen}
      />
      <button
        type="button"
        aria-label="Close panel"
        title="Close panel"
        onClick={onClosePanel}
        className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-7 items-center justify-center rounded-md"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}

/** Empty right panel: large tiles for each surface, like the apps launcher. */
export function PanelLauncher({
  codingEnabled,
  onOpen
}: {
  codingEnabled: boolean
  onOpen: (tab: PanelTab) => void
}) {
  return (
    <div className="flex h-full items-center justify-center p-5">
      <div className="grid w-full max-w-[22rem] grid-cols-2 gap-2 sm:grid-cols-3">
        {panelTabsFor(codingEnabled).map(tab => {
          const item = TAB_META[tab]
          const Icon = item.icon
          return (
            <button
              key={tab}
              type="button"
              onClick={() => onOpen(tab)}
              className="border-border/70 hover:bg-muted/70 flex min-h-[5.5rem] flex-col items-center justify-center gap-2 rounded-xl border bg-background px-2 text-sm"
            >
              <Icon className="text-muted-foreground size-5" />
              <span>{item.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Right-edge rail shown while the panel is closed. */
export function PanelAppRail({
  codingEnabled,
  repositoryName = null,
  onOpen,
  onShowApps
}: {
  codingEnabled: boolean
  repositoryName?: string | null
  onOpen: (tab: PanelTab) => void
  onShowApps: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  return (
    <div
      className={
        expanded
          ? 'bg-background/95 absolute top-3 right-3 z-20 flex w-52 flex-col gap-0.5 rounded-xl p-1.5 shadow-lg'
          : 'bg-background/95 absolute top-3 right-3 z-20 flex w-10 flex-col items-center gap-0.5 rounded-xl p-1 shadow-lg'
      }
    >
      <button
        type="button"
        aria-label={expanded ? 'Collapse apps' : 'Expand apps'}
        title={expanded ? 'Collapse apps' : 'Expand apps'}
        onClick={() => setExpanded(current => !current)}
        className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex h-8 items-center justify-center rounded-md px-2"
      >
        {expanded ? (
          <ChevronsRight className="size-4" />
        ) : (
          <ChevronsLeft className="size-4" />
        )}
      </button>
      {expanded && repositoryName ? (
        <p className="text-muted-foreground truncate px-2 py-1 text-[11px]">
          On {repositoryName}
        </p>
      ) : null}
      {panelTabsFor(codingEnabled).map(tab => {
        const item = TAB_META[tab]
        const Icon = item.icon
        return (
          <button
            key={tab}
            type="button"
            aria-label={item.label}
            title={item.label}
            onClick={() => onOpen(tab)}
            className={
              expanded
                ? 'text-foreground/85 hover:bg-muted flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-8 items-center justify-center rounded-md'
            }
          >
            <Icon className="size-4 shrink-0" />
            {expanded ? <span>{item.label}</span> : null}
          </button>
        )
      })}
      <button
        type="button"
        aria-label="Show Apps"
        title="Show Apps"
        onClick={onShowApps}
        className={
          expanded
            ? 'text-foreground/85 hover:bg-muted flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-8 items-center justify-center rounded-md'
        }
      >
        <Plus className="size-4 shrink-0" />
        {expanded ? <span>Show Apps</span> : null}
      </button>
    </div>
  )
}
