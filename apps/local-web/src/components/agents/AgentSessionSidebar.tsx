import { LocalAgentClient } from '@sandwalk/agent-local-client'
import type {
  AgentProject,
  AgentSession,
  BackendHealth,
  SessionGroup
} from '@sandwalk/agent-ui-core'
import {
  Bell,
  Globe2,
  Home,
  LayoutDashboard,
  LibraryBig,
  Search,
  Send
} from 'lucide-react'
import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useMemo,
  useState
} from 'react'
import { type NavigateFunction, useLocation } from 'react-router-dom'

import { CapySidebarButton } from '@/components/agents/capy/CapySidebarButton'
import { ProjectSelector } from '@/components/agents/ProjectSelector'
import {
  chatListedUnderRepository,
  SidebarRepositoriesSection
} from '@/components/agents/session-sidebar/sidebar-repositories-section'
import { useSessionTabColors } from '@/components/agents/session-tab-colors'
import { SidebarUserMenu } from '@/components/agents/SidebarUserMenu'
import { DesktopDragRegion } from '@/components/DesktopDragRegion'
import { SandwalkMark } from '@/components/SandwalkMark'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from '@/components/ui/tooltip'
import { useCodingFeatures } from '@/hooks/useCodingFeatures'
import { useSessionAttentionIds } from '@/hooks/useSessionAttention'
import { useStableCallback } from '@/hooks/useStableCallback'
import type { SessionActivityMap } from '@/lib/session-activity'
import { markAllSessionsRead } from '@/lib/session-attention'
import type { TabItemSection } from '@/lib/sessions'
import { shortcutLabel } from '@/lib/shortcut-label'
import {
  readSidebarUnreadFilter,
  UNREAD_DOT_COLOR,
  writeSidebarUnreadFilter
} from '@/lib/sidebar-unread-filter'
import { cn } from '@/lib/utils'

import { SidebarBatchBar } from './session-sidebar/sidebar-batch-bar'
import { SidebarSessionList } from './session-sidebar/sidebar-session-list'

type SessionSection = TabItemSection

type AgentSessionSidebarProps = {
  client: LocalAgentClient
  projects: AgentProject[]
  activeProjectId: string | null
  sections: SessionSection[]
  collapsedSidebarSections: Record<string, boolean>
  sessionId: string | null
  activityBySessionId: SessionActivityMap
  orderedVisibleSessionIds: string[]
  selectedSessionIds: Set<string>
  threadMenuOpenId: string | null
  batchBusy: boolean
  sidebarUserName: string | null
  health: BackendHealth | null
  backendUrl: string | null
  navigate: NavigateFunction
  onNavigateHome: () => void
  onSelectAllProjects: () => void
  onSelectProject: (projectId: string) => void
  onNewProject: () => void
  onRefreshProjects?: () => void | Promise<void>
  onOpenGlobalSearch: () => void
  onCreateSession: () => void
  onClearSessionSelection: () => void
  onBatchMarkReadSelected: () => void
  onBatchArchiveSelected: () => void | Promise<void>
  onBatchMoveSelected: (projectId: string | null) => void | Promise<void>
  onBatchExportSelected: () => void | Promise<void>
  onBatchDeletePending: () => void
  onBatchSplitView?: () => void
  canBatchSplitView?: boolean
  onSelectTabGroup?: (groupId: string) => void
  onRenameTabGroup?: (group: SessionGroup) => void
  onDissolveTabGroup?: (groupId: string) => void
  onCloseTabGroup?: (groupId: string) => void
  onSetTabGroupColor?: (groupId: string, color: string | null) => void
  onSetTabGroupPinned?: (groupId: string, pinned: boolean) => void
  onGoToChatProject?: (chat: AgentSession) => void
  activeGroupChildId?: string | null
  openGroupId?: string | null
  setTabGroupActiveChat?: (groupId: string, chatId: string) => void
  setCollapsedSidebarSections: Dispatch<SetStateAction<Record<string, boolean>>>
  selectSessionRange: (orderedIds: string[], targetId: string) => void
  toggleSessionSelected: (targetId: string) => void
  setSelectionAnchorId: (targetId: string) => void
  openSessionTab: (sessionId: string) => void
  prefetchSessionMessages: (sessionId: string) => void | Promise<void>
  setThreadMenuOpenId: Dispatch<SetStateAction<string | null>>
  openRenameDialog: (target: AgentSession) => void
  updateSession: (
    target: AgentSession,
    changes: Parameters<LocalAgentClient['updateSession']>[1]
  ) => void | Promise<void>
  exportTranscript: (target: AgentSession) => void | Promise<void>
  setDeleteTarget: Dispatch<SetStateAction<AgentSession | null>>
  onLogout: () => void | Promise<void>
  onRefreshUser: () => void | Promise<void>
  /** FAS-107 GF6: terminals of the active project. Optional. */
  terminals?: import('@sandwalk/agent-ui-core').TerminalSession[]
  /** Deletes the terminal (kill the shell + remove row). */
  onCloseTerminal?: (terminalId: string) => void
  onRemoveTerminalFromSplit?: (terminalId: string) => void
  /** Active terminal id when the current URL is `/terminals/:id`. */
  activeTerminalId?: string | null
  onMoveTerminalToProject?: (
    terminalId: string,
    projectId: string | null
  ) => void | Promise<void>
  onRenameTerminal?: (terminalId: string) => void
  onToggleTerminalOrganizeLabel?: (
    terminalId: string,
    label: 'pinned' | 'archive'
  ) => void | Promise<void>
}

export function AgentSessionSidebar({
  client,
  projects,
  activeProjectId,
  sections,
  collapsedSidebarSections,
  sessionId,
  activityBySessionId,
  orderedVisibleSessionIds,
  selectedSessionIds,
  threadMenuOpenId,
  batchBusy,
  sidebarUserName,
  health,
  backendUrl,
  navigate,
  onNavigateHome,
  onSelectAllProjects,
  onSelectProject,
  onNewProject,
  onRefreshProjects,
  onOpenGlobalSearch,
  onCreateSession,
  onClearSessionSelection,
  onBatchMarkReadSelected,
  onBatchArchiveSelected,
  onBatchMoveSelected,
  onBatchExportSelected,
  onBatchDeletePending,
  onBatchSplitView,
  canBatchSplitView,
  onSelectTabGroup,
  onRenameTabGroup,
  onDissolveTabGroup,
  onCloseTabGroup,
  onSetTabGroupColor,
  onSetTabGroupPinned,
  onGoToChatProject,
  activeGroupChildId,
  openGroupId,
  setTabGroupActiveChat,
  setCollapsedSidebarSections,
  selectSessionRange,
  toggleSessionSelected,
  setSelectionAnchorId,
  openSessionTab,
  prefetchSessionMessages,
  setThreadMenuOpenId,
  openRenameDialog,
  updateSession,
  exportTranscript,
  setDeleteTarget,
  onLogout,
  onRefreshUser,
  onCloseTerminal,
  onRemoveTerminalFromSplit,
  activeTerminalId,
  onMoveTerminalToProject,
  onRenameTerminal,
  onToggleTerminalOrganizeLabel
}: AgentSessionSidebarProps) {
  const location = useLocation()
  const attentionIds = useSessionAttentionIds()
  const { setTabColor } = useSessionTabColors()
  const codingEnabled = useCodingFeatures(client)
  const [repositoryPaths, setRepositoryPaths] = useState<Set<string>>(
    () => new Set()
  )
  useEffect(() => {
    if (!codingEnabled) {
      setRepositoryPaths(new Set())
      return
    }
    let cancelled = false
    client
      .listRepositories()
      .then(rows => {
        if (!cancelled) setRepositoryPaths(new Set(rows.map(row => row.path)))
      })
      .catch(() => {
        if (!cancelled) setRepositoryPaths(new Set())
      })
    return () => {
      cancelled = true
    }
  }, [client, codingEnabled])
  // Chats in the current scope, for the Repositories section. Kept in a
  // memo so the memoized list below does not re-render on every pass.
  const scopeChats = useMemo(
    () =>
      sections.flatMap(section =>
        section.items.flatMap(item =>
          item.kind === 'chat' ? [item.session] : []
        )
      ),
    [sections]
  )
  const stableOpenRepositoryChat = useStableCallback((id: string) => {
    openSessionTab(id)
    navigate(`/agents/${id}`)
  })
  const stableCreateSession = useStableCallback(onCreateSession)
  // Repository chats stay under their folder. The date list keeps the rest.
  const listSections = useMemo(() => {
    if (repositoryPaths.size === 0) return sections
    return sections
      .map(section => ({
        ...section,
        items: section.items.filter(
          item =>
            // Archived repository chats stay in Archived. Every other
            // repository chat lives only under its folder.
            section.id === 'archive' ||
            item.kind !== 'chat' ||
            !chatListedUnderRepository(item.session, repositoryPaths)
        )
      }))
      .filter(section => section.items.length > 0)
  }, [repositoryPaths, sections])
  // Handlers recreated by parent hooks on every render would defeat the
  // list's memo; pin their identity here (they always call the latest).
  const stableSelectSessionRange = useStableCallback(selectSessionRange)
  const stableToggleSessionSelected = useStableCallback(toggleSessionSelected)
  const stableOpenRenameDialog = useStableCallback(openRenameDialog)
  const stableUpdateSession = useStableCallback(updateSession)
  const stableExportTranscript = useStableCallback(exportTranscript)
  const stableOnSelectTabGroup = useStableCallback(onSelectTabGroup)
  const stableOnRenameTabGroup = useStableCallback(onRenameTabGroup)
  const stableOnDissolveTabGroup = useStableCallback(onDissolveTabGroup)
  const stableOnCloseTabGroup = useStableCallback(onCloseTabGroup)
  const stableOnSetTabGroupColor = useStableCallback(onSetTabGroupColor)
  const stableOnSetTabGroupPinned = useStableCallback(onSetTabGroupPinned)
  const stableOnGoToChatProject = useStableCallback(onGoToChatProject)
  const stableOnCloseTerminal = useStableCallback(onCloseTerminal)
  const stableOnRemoveTerminalFromSplit = useStableCallback(
    onRemoveTerminalFromSplit
  )
  const stableOnMoveTerminalToProject = useStableCallback(
    onMoveTerminalToProject
  )
  const stableOnRenameTerminal = useStableCallback(onRenameTerminal)
  const stableOnToggleTerminalOrganizeLabel = useStableCallback(
    onToggleTerminalOrganizeLabel
  )
  const stableSetTabGroupActiveChat = useStableCallback(setTabGroupActiveChat)
  const stableOnClearSessionSelection = useStableCallback(
    onClearSessionSelection
  )
  const [unreadOnly, setUnreadOnly] = useState(readSidebarUnreadFilter)
  const repositoriesSection = useMemo(
    () => (
      <SidebarRepositoriesSection
        client={client}
        chats={scopeChats}
        activeSessionId={sessionId}
        onOpenChat={stableOpenRepositoryChat}
        onNewChat={stableCreateSession}
        unreadOnly={unreadOnly}
        chatActions={{
          projects,
          navigate,
          selectedSessionIds,
          threadMenuOpenId,
          activityBySessionId,
          attentionIds,
          selectSessionRange: stableSelectSessionRange,
          toggleSessionSelected: stableToggleSessionSelected,
          setSelectionAnchorId,
          openSessionTab,
          prefetchSessionMessages,
          setThreadMenuOpenId,
          openRenameDialog: stableOpenRenameDialog,
          updateSession: stableUpdateSession,
          exportTranscript: stableExportTranscript,
          setDeleteTarget,
          setCollapsedSidebarSections,
          setTabColor
        }}
      />
    ),
    [
      activityBySessionId,
      attentionIds,
      client,
      navigate,
      openSessionTab,
      prefetchSessionMessages,
      projects,
      scopeChats,
      selectedSessionIds,
      sessionId,
      setCollapsedSidebarSections,
      setDeleteTarget,
      setSelectionAnchorId,
      setTabColor,
      setThreadMenuOpenId,
      stableCreateSession,
      stableExportTranscript,
      stableOpenRenameDialog,
      stableOpenRepositoryChat,
      stableSelectSessionRange,
      stableToggleSessionSelected,
      stableUpdateSession,
      threadMenuOpenId,
      unreadOnly
    ]
  )
  const [bellMenuOpen, setBellMenuOpen] = useState(false)
  const hasUnread = attentionIds.size > 0
  const markAllRead = useStableCallback(() => {
    markAllSessionsRead()
    setBellMenuOpen(false)
  })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'KeyU' || !event.altKey || !event.metaKey) return
      event.preventDefault()
      setUnreadOnly(current => {
        const next = !current
        writeSidebarUnreadFilter(next)
        return next
      })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const isLibrary =
    location.pathname === '/library' ||
    location.pathname.startsWith('/library/')
  const isSites =
    location.pathname === '/sites' || location.pathname.startsWith('/sites/')
  const isProjectHome =
    Boolean(activeProjectId) &&
    location.pathname === `/projects/${activeProjectId}`
  return (
    <>
      <div className="sandwalk-sidebar-chrome shrink-0 px-3 pb-2 pt-0.5">
        {/* Same px-2.5 as nav rows; mark is larger but left-aligned to the icon column. */}
        <div className="mb-2 flex items-center gap-1.5 px-2.5">
          <button
            type="button"
            className="hover:bg-sidebar-accent/50 -ml-2 inline-flex size-8 shrink-0 items-center justify-center rounded-md"
            onClick={onNavigateHome}
            aria-label="Home"
            title="Home"
          >
            <SandwalkMark className="size-5" />
          </button>
          <ProjectSelector
            projects={projects}
            value={activeProjectId}
            onSelectAll={onSelectAllProjects}
            onSelectProject={onSelectProject}
            onNewProject={onNewProject}
            onRefresh={onRefreshProjects}
          />
          <DesktopDragRegion className="min-h-8 min-w-0 flex-1 self-stretch" />
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground hover:text-foreground size-6 shrink-0"
                  onClick={onOpenGlobalSearch}
                  aria-label="Search"
                >
                  <Search className="size-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                Search {shortcutLabel({ mod: true, key: 'K' })}
              </TooltipContent>
            </Tooltip>
            <DropdownMenu open={bellMenuOpen} onOpenChange={setBellMenuOpen}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className={cn(
                        'relative size-6 shrink-0 rounded-full',
                        unreadOnly
                          ? 'bg-[#5EB3FF]/20 text-[#5EB3FF] hover:bg-[#5EB3FF]/25 hover:text-[#5EB3FF]'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                      onPointerDown={event => {
                        // Left click toggles the unread filter. The menu
                        // opens from a right-click only.
                        if (event.button === 0) event.preventDefault()
                      }}
                      onClick={() => {
                        setUnreadOnly(current => {
                          const next = !current
                          writeSidebarUnreadFilter(next)
                          return next
                        })
                      }}
                      onContextMenu={event => {
                        event.preventDefault()
                        setBellMenuOpen(true)
                      }}
                      aria-pressed={unreadOnly}
                      aria-label={
                        unreadOnly ? 'Show all chats' : 'Show unread chats'
                      }
                    >
                      <Bell className="size-3" />
                      {hasUnread ? (
                        <span
                          className="absolute right-0.5 top-0.5 size-1.5 rounded-full"
                          style={{ backgroundColor: UNREAD_DOT_COLOR }}
                          aria-hidden
                        />
                      ) : null}
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {unreadOnly ? 'Show all chats' : 'Show unread'}{' '}
                  {shortcutLabel({ mod: true, alt: true, key: 'U' })}
                </TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end" className="min-w-40">
                <DropdownMenuItem disabled={!hasUnread} onSelect={markAllRead}>
                  Mark all as read
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </TooltipProvider>
        </div>
        {activeProjectId ? (
          <button
            type="button"
            className={cn(
              'mb-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px]',
              isProjectHome
                ? 'bg-sidebar-accent/55 text-foreground'
                : 'text-foreground/80 hover:bg-sidebar-accent/50 hover:text-foreground'
            )}
            onClick={() => navigate(`/projects/${activeProjectId}`)}
          >
            <Home className="size-3.5" />
            Project Home
          </button>
        ) : null}
        <button
          type="button"
          className="text-foreground/80 hover:bg-sidebar-accent/50 hover:text-foreground flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px]"
          onClick={() => void onCreateSession()}
        >
          <span className="inline-flex items-center gap-2">
            <Send className="size-3.5" />
            New Agent
          </span>
          <span className="text-muted-foreground/80 text-[11px]">
            {shortcutLabel({ mod: true, key: 'N' })}
          </span>
        </button>
        <button
          type="button"
          className="text-foreground/80 hover:bg-sidebar-accent/50 hover:text-foreground mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px]"
          onClick={() => navigate('/dashboard')}
        >
          <LayoutDashboard className="size-3.5" />
          Dashboard
        </button>
        <button
          type="button"
          className={cn(
            'mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px]',
            isLibrary
              ? 'bg-sidebar-accent/55 text-foreground'
              : 'text-foreground/80 hover:bg-sidebar-accent/50 hover:text-foreground'
          )}
          onClick={() => navigate('/library')}
        >
          <LibraryBig className="size-3.5" />
          Library
        </button>
        <button
          type="button"
          className={cn(
            'mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px]',
            isSites
              ? 'bg-sidebar-accent/55 text-foreground'
              : 'text-foreground/80 hover:bg-sidebar-accent/50 hover:text-foreground'
          )}
          onClick={() => navigate('/sites')}
        >
          <Globe2 className="size-3.5" />
          Sites
        </button>
      </div>
      {/* SidebarGroupsRow removido: los grupos ahora viven como items
          dentro de las secciones (Pinned/Today/…) con chevron collapsible
          en `SidebarSessionList`, mismo nivel que un chat. */}
      <SidebarSessionList
        extraTopSection={repositoriesSection}
        sections={listSections}
        scopeKey={activeProjectId}
        collapsedSidebarSections={collapsedSidebarSections}
        sessionId={sessionId}
        activityBySessionId={activityBySessionId}
        orderedVisibleSessionIds={orderedVisibleSessionIds}
        selectedSessionIds={selectedSessionIds}
        threadMenuOpenId={threadMenuOpenId}
        projects={projects}
        navigate={navigate}
        setCollapsedSidebarSections={setCollapsedSidebarSections}
        selectSessionRange={stableSelectSessionRange}
        toggleSessionSelected={stableToggleSessionSelected}
        setSelectionAnchorId={setSelectionAnchorId}
        openSessionTab={openSessionTab}
        prefetchSessionMessages={prefetchSessionMessages}
        setThreadMenuOpenId={setThreadMenuOpenId}
        openRenameDialog={stableOpenRenameDialog}
        updateSession={stableUpdateSession}
        exportTranscript={stableExportTranscript}
        setDeleteTarget={setDeleteTarget}
        onClearSessionSelection={stableOnClearSessionSelection}
        onSelectTabGroup={stableOnSelectTabGroup}
        onRenameTabGroup={stableOnRenameTabGroup}
        onDissolveTabGroup={stableOnDissolveTabGroup}
        onCloseTabGroup={stableOnCloseTabGroup}
        onSetTabGroupColor={stableOnSetTabGroupColor}
        onSetTabGroupPinned={stableOnSetTabGroupPinned}
        activeProjectId={activeProjectId}
        onGoToChatProject={stableOnGoToChatProject}
        activeGroupChildId={activeGroupChildId}
        openGroupId={openGroupId}
        setTabGroupActiveChat={stableSetTabGroupActiveChat}
        unreadOnly={unreadOnly}
        onMarkAllRead={markAllRead}
        activeTerminalId={activeTerminalId ?? null}
        onCloseTerminal={stableOnCloseTerminal}
        onRemoveTerminalFromSplit={stableOnRemoveTerminalFromSplit}
        onMoveTerminalToProject={stableOnMoveTerminalToProject}
        onRenameTerminal={stableOnRenameTerminal}
        onToggleTerminalOrganizeLabel={stableOnToggleTerminalOrganizeLabel}
      />
      <div className="relative shrink-0 p-2">
        <SidebarBatchBar
          selectedCount={selectedSessionIds.size}
          batchBusy={batchBusy}
          projects={projects}
          onClearSelection={onClearSessionSelection}
          onBatchMarkRead={onBatchMarkReadSelected}
          onBatchArchive={() => void onBatchArchiveSelected()}
          onBatchMove={projectId => void onBatchMoveSelected(projectId)}
          onBatchExport={() => void onBatchExportSelected()}
          onBatchDelete={onBatchDeletePending}
          onBatchSplitView={onBatchSplitView}
          canSplitView={canBatchSplitView}
        />
        <CapySidebarButton />
        <SidebarUserMenu
          userName={sidebarUserName}
          onLogout={onLogout}
          onRefreshUser={onRefreshUser}
          backendVersion={health?.version ?? null}
          backendUrl={backendUrl}
          connected={Boolean(health)}
        />
      </div>
    </>
  )
}
