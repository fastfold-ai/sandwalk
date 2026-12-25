import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { WorkspaceFileContent } from '@sandwalk/agent-ui-core'
import type { ReactNode } from 'react'

import { Skeleton } from '@/components/ui/skeleton'

import { FileActionsHeader } from './FileActionsHeader'
import { FileBreadcrumbs } from './FileBreadcrumbs'
import { FilePreview } from './FilePreview'
import { isStructure } from './workspace-utils'

export function WorkspaceFileContentArea({
  filesTabActive: _filesTabActive,
  activePath,
  revealLine,
  active,
  openingPath,
  draft,
  editorDark,
  isDirty,
  saving,
  reloading,
  status,
  browser,
  repositoryName = null,
  onSelectFilesTab: _onSelectFilesTab,
  onCloseTab,
  onOpenModal,
  onDraftChange,
  onSave,
  onReload,
  onDownload,
  onAddToChat,
  onBuildPlan
}: {
  filesTabActive: boolean
  activePath: string | null
  revealLine?: number | null
  active: WorkspaceFileContent | null
  openingPath: string | null
  draft: string
  editorDark: boolean
  isDirty: boolean
  saving: boolean
  reloading?: boolean
  status: string | null
  browser: ReactNode
  repositoryName?: string | null
  client: LocalAgentClient
  sessionId: string
  onSelectFilesTab: () => void
  onCloseTab: (path: string) => void
  onOpenModal: () => void
  onDraftChange: (value: string) => void
  onSave: () => void
  onReload?: () => void
  onDownload: () => void
  onAddToChat: (path: string) => void
  onBuildPlan?: (path: string) => void
}) {
  const preview = active ? (
    <div className="flex min-h-0 flex-1 flex-col">
      <FileActionsHeader
        path={active.path}
        breadcrumbs={
          <FileBreadcrumbs repositoryName={repositoryName} path={active.path} />
        }
        canSave={active.encoding === 'text' && !isStructure(active.path)}
        dirty={isDirty}
        saving={saving}
        reloading={reloading}
        onDownload={onDownload}
        onAddToChat={() => onAddToChat(active.path)}
        onSave={onSave}
        onReload={onReload}
        onExpand={onOpenModal}
        onFind={() => window.dispatchEvent(new Event('sandwalk:find-in-file'))}
        onClose={() => onCloseTab(active.path)}
      />
      <div className="min-h-0 flex-1">
        <FilePreview
          active={active}
          draft={draft}
          editorDark={editorDark}
          revealLine={revealLine}
          onDraftChange={onDraftChange}
          onSave={onSave}
          onBuildPlan={onBuildPlan}
        />
      </div>
      {status ? (
        <div className="text-muted-foreground border-t px-2 py-1 text-[10px]">
          {status}
        </div>
      ) : null}
    </div>
  ) : openingPath || activePath ? (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center pl-3 pr-2">
        <FileBreadcrumbs
          repositoryName={repositoryName}
          path={openingPath || activePath}
        />
      </div>
      <div
        className="grid min-h-0 flex-1 place-items-center px-6"
        aria-busy="true"
      >
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-5/6" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </div>
    </div>
  ) : (
    <div className="text-muted-foreground grid min-h-0 flex-1 place-items-center px-6 text-sm">
      Select a file
    </div>
  )

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-h-0 min-w-[16rem] flex-1 flex-col">{preview}</div>
      <div className="border-border/60 flex w-[11.5rem] shrink-0 flex-col border-l">
        {browser}
      </div>
    </div>
  )
}
