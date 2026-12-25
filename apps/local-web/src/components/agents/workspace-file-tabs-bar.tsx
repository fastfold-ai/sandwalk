import { Icon } from '@iconify/react'
import type { WorkspaceFileContent } from '@sandwalk/agent-ui-core'
import { Maximize2, Minimize2, X } from 'lucide-react'
import {
  type MutableRefObject,
  type RefObject,
  useLayoutEffect,
  useState
} from 'react'
import { createPortal } from 'react-dom'

import { PANEL_FILE_TABS_SLOT_ID } from '@/components/agents/panel-surface-tabs'
import { DesktopDragRegion } from '@/components/DesktopDragRegion'
import { Button } from '@/components/ui/button'
import { getFileIcon } from '@/lib/file-icons'
import { cn } from '@/lib/utils'

/**
 * Open files as tabs. Inside the right panel they render into the panel's
 * own tab row, so there is one strip for surfaces and files. In full screen,
 * or where that row does not exist, they render as their own bar.
 */
export function WorkspaceFileTabsBar({
  tabs,
  filesTabActive,
  activePath,
  openingPath,
  renameFilePath,
  renameFileValue,
  uploadRef,
  renameFileInputRef,
  renameFileIgnoreBlurRef,
  onTogglePanel,
  onSelectFilesTab: _onSelectFilesTab,
  onSelectFileTab,
  onCloseTab,
  fullscreen = false,
  onOpenModal,
  onFileTabContextMenu,
  onRenameFileValueChange,
  onSubmitRenameFile,
  onCancelRenameFile,
  onCommitRenameFileFromBlur,
  onBeginRenameFile,
  onUploadChange
}: {
  tabs: WorkspaceFileContent[]
  filesTabActive: boolean
  activePath: string | null
  openingPath: string | null
  renameFilePath: string | null
  renameFileValue: string
  uploadRef: RefObject<HTMLInputElement | null>
  renameFileInputRef: RefObject<HTMLInputElement | null>
  renameFileIgnoreBlurRef: MutableRefObject<boolean>
  onTogglePanel?: () => void
  onSelectFilesTab: () => void
  onSelectFileTab: (path: string) => void
  onCloseTab: (path: string) => void
  fullscreen?: boolean
  onOpenModal: () => void
  onFileTabContextMenu: (path: string, x: number, y: number) => void
  onRenameFileValueChange: (value: string) => void
  onSubmitRenameFile: () => void
  onCancelRenameFile: () => void
  onCommitRenameFileFromBlur: () => void
  onBeginRenameFile: (path: string) => void
  onUploadChange: (files: FileList | null) => void
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    setSlot(
      fullscreen ? null : document.getElementById(PANEL_FILE_TABS_SLOT_ID)
    )
  }, [fullscreen])

  const row = (
    <>
      <div className="chat-scrollbar-x flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
        {tabs.map(tab => {
          const name = tab.path.split('/').at(-1) || tab.path
          const selected = !filesTabActive && activePath === tab.path
          const renaming = renameFilePath === tab.path
          return (
            <div
              key={tab.path}
              className={cn(
                'group relative flex h-7 max-w-[180px] shrink-0 items-center gap-1.5 rounded-md px-2',
                selected || renaming
                  ? // Highlighted only while Files is the surface on screen.
                    'bg-muted text-foreground group-data-[files-active=false]/slot:bg-transparent group-data-[files-active=false]/slot:text-muted-foreground'
                  : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                renaming && 'max-w-[220px] pr-1.5'
              )}
              onContextMenu={event => {
                if (renaming) return
                event.preventDefault()
                onFileTabContextMenu(tab.path, event.clientX, event.clientY)
              }}
            >
              {renaming ? (
                <input
                  ref={renameFileInputRef}
                  className="bg-background text-foreground h-6 w-full min-w-[6rem] rounded border px-1.5 text-xs font-medium outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={renameFileValue}
                  onFocus={event => event.currentTarget.select()}
                  onChange={event => onRenameFileValueChange(event.target.value)}
                  onClick={event => event.stopPropagation()}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      event.stopPropagation()
                      renameFileIgnoreBlurRef.current = true
                      onSubmitRenameFile()
                    } else if (event.key === 'Escape') {
                      event.preventDefault()
                      event.stopPropagation()
                      onCancelRenameFile()
                    }
                  }}
                  onBlur={() => onCommitRenameFileFromBlur()}
                />
              ) : (
                <>
                  <Icon
                    icon={getFileIcon(name)}
                    className="size-3.5 shrink-0"
                  />
                  <button
                    type="button"
                    className={cn(
                      'max-w-full truncate text-left text-xs',
                      selected && 'font-medium'
                    )}
                    title={tab.path}
                    onClick={() => onSelectFileTab(tab.path)}
                    onDoubleClick={event => {
                      event.preventDefault()
                      onBeginRenameFile(tab.path)
                    }}
                  >
                    {name}
                  </button>
                  <button
                    type="button"
                    className="bg-muted hover:bg-background/80 absolute right-0.5 top-1/2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-sm opacity-0 group-hover:opacity-100"
                    aria-label={`Close ${name}`}
                    onClick={event => {
                      event.stopPropagation()
                      onCloseTab(tab.path)
                    }}
                  >
                    <X className="size-3.5" />
                  </button>
                </>
              )}
            </div>
          )
        })}
        {openingPath && !tabs.some(tab => tab.path === openingPath) ? (
          <div className="bg-muted text-foreground flex h-7 max-w-[180px] shrink-0 items-center rounded-md px-2">
            <span className="max-w-full truncate text-xs" title={openingPath}>
              {openingPath.split('/').at(-1) || openingPath}
            </span>
          </div>
        ) : null}
      </div>
      <div className="ml-auto flex shrink-0 items-center">
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          title={fullscreen ? 'Exit Full Screen' : 'Open full screen'}
          aria-label={fullscreen ? 'Exit Full Screen' : 'Open full screen'}
          onClick={onOpenModal}
        >
          {fullscreen ? (
            <Minimize2 className="size-3.5" />
          ) : (
            <Maximize2 className="size-3.5" />
          )}
        </Button>
        {onTogglePanel && !slot ? (
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            title="Hide files panel"
            aria-label="Hide files panel"
            onClick={onTogglePanel}
          >
            <X className="size-3.5" />
          </Button>
        ) : null}
      </div>
    </>
  )

  const upload = (
    <input
      ref={uploadRef}
      hidden
      type="file"
      multiple
      onChange={event => {
        onUploadChange(event.target.files)
        event.target.value = ''
      }}
    />
  )

  if (slot) {
    return (
      <>
        {createPortal(
          <div className="flex h-full min-w-0 flex-1 items-center gap-1 pl-1">
            {row}
          </div>,
          slot
        )}
        {upload}
      </>
    )
  }

  if (fullscreen) {
    // Full screen covers the window's title bar. On macOS the strip starts
    // after the traffic lights, and it stays a handle for moving the window.
    return (
      <DesktopDragRegion
        asTitleBar
        className="sandwalk-shell-nav-strip-mac border-border/60 relative z-20 flex h-12 shrink-0 items-center gap-1 border-b px-1.5"
      >
        {row}
        {upload}
      </DesktopDragRegion>
    )
  }

  return (
    <div className="border-border/60 relative z-20 flex h-9 shrink-0 items-center gap-1 border-b px-1.5">
      {row}
      {upload}
    </div>
  )
}
