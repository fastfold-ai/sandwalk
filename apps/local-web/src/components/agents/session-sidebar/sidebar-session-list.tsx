import { LocalAgentClient } from '@sandwalk/agent-local-client'
import type {
  AgentProject,
  AgentSession,
  TerminalSession
} from '@sandwalk/agent-ui-core'
import {
  Archive,
  ArrowUpRight,
  Check,
  ChevronDown,
  Columns2,
  Copy,
  Download,
  Folder,
  MoreHorizontal,
  Pencil,
  Pin,
  Search,
  Trash2
} from 'lucide-react'
import {
  type Dispatch,
  memo,
  type MouseEvent,
  type SetStateAction,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { flushSync } from 'react-dom'
import type { NavigateFunction } from 'react-router-dom'

import { isExternalAgentKind } from '@/components/agents/ExternalAgentIcon'
import { ProjectPicker } from '@/components/agents/ProjectPicker'
import { useSessionTabColors } from '@/components/agents/session-tab-colors'
import { SessionActionsMenu } from '@/components/agents/SessionActionsMenu'
import { SessionSourceIcon } from '@/components/agents/SessionSourceIcon'
import { SessionStatusIcon } from '@/components/agents/SessionStatusIcon'
import { GroupDissolveDialog } from '@/components/agents/SessionTabs'
import { TabInlineColorRow } from '@/components/agents/tab-context-menu'
import { TerminalActionsMenu } from '@/components/agents/TerminalActionsMenu'
import { TerminalTypeIcon } from '@/components/agents/TerminalTypeIcon'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useSessionAttentionIds } from '@/hooks/useSessionAttention'
import { duplicateChat } from '@/lib/duplicate-chat'
import { navigateToSession } from '@/lib/navigate-session'
import { perfCount } from '@/lib/perf-probe'
import type { SessionActivityMap } from '@/lib/session-activity'
import {
  type GroupChild,
  relativeTime,
  type TabItemSection
} from '@/lib/sessions'
import {
  isSidebarGroupExpanded,
  setSidebarGroupExpanded
} from '@/lib/sidebar-group-expanded'
import {
  groupRowSelected,
  splitChildSelected
} from '@/lib/sidebar-group-selection'
import {
  filterSectionsToUnread,
  UNREAD_DOT_COLOR
} from '@/lib/sidebar-unread-filter'
import { cn } from '@/lib/utils'

export function UnreadDot({ className }: { className?: string }) {
  return (
    <span
      className={cn('size-2 shrink-0 rounded-full', className)}
      style={{ backgroundColor: UNREAD_DOT_COLOR }}
      aria-label="Unread"
    />
  )
}

/** Initial rows per sidebar section; "Load more" reveals the next page. */
const SECTION_PAGE_SIZE = 40

/** Hover: scroll truncated titles RTL so the full label can be read. */
function SidebarMarqueeTitle({ text }: { text: string }) {
  const wrapRef = useRef<HTMLSpanElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const revealTimerRef = useRef<number | null>(null)
  const [overflow, setOverflow] = useState(0)
  const [hovering, setHovering] = useState(false)
  // Drop the right-edge fade early so the end of the title reads cleanly
  // before the scroll animation fully settles.
  const [revealEnd, setRevealEnd] = useState(false)

  const measureOverflow = () => {
    const wrap = wrapRef.current
    const node = textRef.current
    if (!wrap || !node) return 0
    return Math.max(0, node.scrollWidth - wrap.clientWidth)
  }

  const clearRevealTimer = () => {
    if (revealTimerRef.current == null) return
    window.clearTimeout(revealTimerRef.current)
    revealTimerRef.current = null
  }

  useEffect(() => {
    const update = () => setOverflow(measureOverflow())
    update()
    const wrap = wrapRef.current
    if (!wrap || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [text])

  useEffect(() => () => clearRevealTimer(), [])

  // Soft start, then crawl to a stop; snap back instantly on leave.
  const durationSec =
    overflow > 0 ? Math.min(13, Math.max(2.6, overflow / 24)) : 0.45
  // Mild ease-in, stronger ease-out — slower takeoff, slow finish.
  const easing = 'cubic-bezier(0.35, 0.12, 0.2, 1)'

  // Edge “diffusion”: fade into the row so hard crops disappear.
  // Idle → right fade; early scroll → both; after ~40% → left only.
  const edgeFade =
    overflow <= 0
      ? undefined
      : hovering && revealEnd
        ? 'linear-gradient(to right, transparent, #000 14px, #000 100%)'
        : hovering
          ? 'linear-gradient(to right, transparent, #000 14px, #000 calc(100% - 14px), transparent)'
          : 'linear-gradient(to right, #000 0%, #000 calc(100% - 16px), transparent)'

  return (
    <span
      ref={wrapRef}
      className="min-w-0 flex-1 overflow-hidden"
      style={
        edgeFade
          ? {
              maskImage: edgeFade,
              WebkitMaskImage: edgeFade
            }
          : undefined
      }
      onMouseEnter={() => {
        const next = measureOverflow()
        setOverflow(next)
        setRevealEnd(false)
        clearRevealTimer()
        if (next <= 0) return
        setHovering(true)
        const duration =
          Math.min(13, Math.max(2.6, next / 24)) * 1000
        // Reveal the trailing edge mid-scroll (~40%), not at the end.
        revealTimerRef.current = window.setTimeout(() => {
          setRevealEnd(true)
          revealTimerRef.current = null
        }, duration * 0.4)
      }}
      onMouseLeave={() => {
        clearRevealTimer()
        setHovering(false)
        setRevealEnd(false)
      }}
    >
      <span
        ref={textRef}
        // `leading-4` (16px) alinea la altura de la caja del título con la
        // del ícono de status (size-3.5 = 14px) + timestamp: con items-center
        // en el row, la diferencia visual entre las cajas queda mínima y el
        // glifo del texto se percibe en la misma guía horizontal. Con
        // `leading-snug` (1.375 = 17.9px) el texto se veía un pelo arriba.
        className="text-foreground/90 group-hover:text-foreground inline-block whitespace-nowrap text-[13px] leading-4 will-change-transform"
        style={{
          transform:
            hovering && overflow > 0
              ? `translateX(-${overflow}px)`
              : 'translateX(0)',
          transition: hovering
            ? `transform ${durationSec}s ${easing}`
            : 'none'
        }}
      >
        {text}
      </span>
    </span>
  )
}

import { SidebarTerminalRow } from './sidebar-terminals-section'

type SessionSection = TabItemSection

export type SidebarSessionListProps = {
  sections: SessionSection[]
  /** When this changes, the list cross-fades instead of hard-swapping. */
  scopeKey?: string | null
  collapsedSidebarSections: Record<string, boolean>
  sessionId: string | null
  /** Spinner / approval flags only — see `useSessionActivity`. */
  activityBySessionId: SessionActivityMap
  orderedVisibleSessionIds: string[]
  selectedSessionIds: Set<string>
  threadMenuOpenId: string | null
  projects: AgentProject[]
  navigate: NavigateFunction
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
  onClearSessionSelection: () => void
  onSelectTabGroup?: (groupId: string) => void
  onRenameTabGroup?: (group: import('@sandwalk/agent-ui-core').SessionGroup) => void
  onDissolveTabGroup?: (groupId: string) => void
  /** X4.2b: cerrar el chip del grupo del strip desde el menú del sidebar. */
  onCloseTabGroup?: (groupId: string) => void
  onSetTabGroupColor?: (groupId: string, color: string | null) => void
  onSetTabGroupPinned?: (groupId: string, pinned: boolean) => void
  /**
   * Proyecto activo en el shell. Sirve para clasificar los chats hijos
   * de un split como "nativos" (mismo proyecto) o "invitados" (otro).
   * En "All projects" (null) todos son nativos.
   */
  activeProjectId: string | null
  /** Cambia el scope al proyecto natal del chat y navega hacia él. */
  onGoToChatProject?: (chat: AgentSession) => void
  /**
   * ID del chat focused dentro del grupo activo (si hay). Sirve para
   * pintar en el sidebar cuál chat del split está activo — no solo el
   * grupo. Cuando no estás en un grupo, es null.
   */
  activeGroupChildId?: string | null
  /** Group whose route is open. Null on a solo chat. */
  openGroupId?: string | null
  /**
   * Setea el chat activo dentro de un grupo. Se llama cuando el usuario
   * clickea un chat hijo desde el sidebar: en vez de navegar al chat como
   * tab individual, abrimos el grupo con ese chat enfocado en el split.
   */
  setTabGroupActiveChat?: (groupId: string, chatId: string) => void
  unreadOnly?: boolean
  /** Clears every sidebar unread dot. Shown while the unread filter is on. */
  onMarkAllRead?: () => void
  /** @deprecated FAS-107 pre-mix: terminals now interleave into the
   * regular date buckets (Today / Yesterday / …) via `groupTabItems`. */
  extraTopSection?: React.ReactNode
  /** FAS-107 GF6/GF8: terminal rendering hooks used by inline rows. */
  activeTerminalId?: string | null
  onCloseTerminal?: (terminalId: string) => void
  onRemoveTerminalFromSplit?: (terminalId: string) => void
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

function SidebarSessionListInner({
  sections,
  scopeKey = null,
  collapsedSidebarSections,
  sessionId,
  activityBySessionId,
  selectedSessionIds,
  threadMenuOpenId,
  projects,
  navigate,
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
  onSelectTabGroup,
  onRenameTabGroup,
  onDissolveTabGroup,
  onCloseTabGroup,
  onSetTabGroupColor,
  onSetTabGroupPinned,
  activeProjectId,
  onGoToChatProject,
  activeGroupChildId,
  openGroupId = null,
  setTabGroupActiveChat,
  unreadOnly = false,
  onMarkAllRead,
  extraTopSection,
  activeTerminalId,
  onCloseTerminal,
  onRemoveTerminalFromSplit,
  onMoveTerminalToProject,
  onRenameTerminal,
  onToggleTerminalOrganizeLabel
}: SidebarSessionListProps) {
  perfCount('render.SidebarSessionList')
  const [displayedSections, setDisplayedSections] = useState(sections)
  const [listOpacity, setListOpacity] = useState(1)
  const [visibleBySection, setVisibleBySection] = useState<
    Record<string, number>
  >({})
  const { tabColors, setTabColor } = useSessionTabColors()
  const attentionIds = useSessionAttentionIds()
  const previousScopeRef = useRef(scopeKey)
  const sectionsRef = useRef(sections)
  sectionsRef.current = sections

  useEffect(() => {
    if (previousScopeRef.current === scopeKey) return
    previousScopeRef.current = scopeKey
    // Soft cross-fade when the project scope filter changes.
    let cancelled = false
    setListOpacity(0)
    setVisibleBySection({})
    const timer = window.setTimeout(() => {
      if (cancelled) return
      setDisplayedSections(sectionsRef.current)
      requestAnimationFrame(() => {
        if (!cancelled) setListOpacity(1)
      })
    }, 90)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [scopeKey])

  useEffect(() => {
    // Keep the list fresh for pin/rename/status updates without fading.
    if (listOpacity < 1) return
    setDisplayedSections(sections)
  }, [sections, listOpacity])

  const listSections = useMemo(
    () =>
      unreadOnly
        ? filterSectionsToUnread(displayedSections, attentionIds)
        : displayedSections,
    [attentionIds, displayedSections, unreadOnly]
  )

  // Keep the active session in view even if it sits past the first page.
  useEffect(() => {
    if (!sessionId) return
    setVisibleBySection(current => {
      let next: Record<string, number> | null = null
      for (const section of listSections) {
        const index = section.items.findIndex(item => item.id === sessionId)
        if (index < 0) continue
        const needed =
          Math.ceil((index + 1) / SECTION_PAGE_SIZE) * SECTION_PAGE_SIZE
        const shown = current[section.id] ?? SECTION_PAGE_SIZE
        if (shown >= needed) continue
        if (!next) next = { ...current }
        next[section.id] = needed
      }
      return next ?? current
    })
  }, [listSections, sessionId])

  const orderedRenderedSessionIds = useMemo(() => {
    const ids: string[] = []
    for (const section of listSections) {
      if (collapsedSidebarSections[section.id]) continue
      const limit = visibleBySection[section.id] ?? SECTION_PAGE_SIZE
      for (const item of section.items.slice(0, limit)) ids.push(item.id)
    }
    return ids
  }, [collapsedSidebarSections, listSections, visibleBySection])

  return (
    <ScrollArea className="flex-1">
      <div
        className="space-y-2.5 p-2.5 transition-opacity duration-150 ease-out"
        style={{ opacity: listOpacity }}
      >
        {unreadOnly && attentionIds.size > 0 && onMarkAllRead ? (
          <button
            type="button"
            className="text-foreground/80 hover:bg-sidebar-accent/50 hover:text-foreground w-full rounded-md px-2 py-1 text-left text-[12px]"
            onClick={onMarkAllRead}
          >
            Mark all as read
          </button>
        ) : null}
        {extraTopSection}
        {listSections.length === 0 ? (
          <p className="text-muted-foreground px-1.5 py-2 text-[13px]">
            {unreadOnly ? 'No unread chats' : 'No Agents Yet'}
          </p>
        ) : (
          listSections.map(section => {
            const limit = visibleBySection[section.id] ?? SECTION_PAGE_SIZE
            const visibleItems = section.items.slice(0, limit)
            const remaining = Math.max(0, section.items.length - visibleItems.length)
            const collapsed = Boolean(collapsedSidebarSections[section.id])
            return (
              <div key={section.id} className="space-y-0.5">
                <button
                  type="button"
                  className="text-muted-foreground/80 hover:text-foreground group/sec flex w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-left text-[12px]"
                  aria-expanded={!collapsed}
                  aria-label={
                    collapsed
                      ? `Expand ${section.title}`
                      : `Collapse ${section.title}`
                  }
                  onClick={() =>
                    setCollapsedSidebarSections(current => ({
                      ...current,
                      [section.id]: !current[section.id]
                    }))
                  }
                >
                  <span className="min-w-0 truncate">{section.title}</span>
                  <span
                    className="bg-muted text-foreground/70 inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded px-1 text-[10px] font-semibold tabular-nums"
                    aria-hidden
                  >
                    {section.items.length}
                  </span>
                  <ChevronDown
                    className={cn(
                      'size-3.5 shrink-0 transition-[opacity,transform]',
                      collapsed
                        ? '-rotate-90 opacity-100'
                        : 'opacity-0 group-hover/sec:opacity-100'
                    )}
                    aria-hidden
                  />
                </button>
                {collapsed ? null : (
                <ul className="space-y-px">
                    {visibleItems.map(item => {
                      if (item.kind === 'group') {
                        return (
                          <SidebarGroupItem
                            key={item.id}
                            group={item.group}
                            children={item.children}
                            activeId={sessionId}
                            activityBySessionId={activityBySessionId}
                            tabColors={tabColors}
                            selectedSessionIds={selectedSessionIds}
                            attentionIds={attentionIds}
                            activeChildId={activeGroupChildId ?? null}
                            openGroupId={openGroupId}
                            onSelectGroup={onSelectTabGroup}
                            onRenameGroup={onRenameTabGroup}
                            onDissolveGroup={onDissolveTabGroup}
                            onCloseGroup={onCloseTabGroup}
                            onSetGroupColor={onSetTabGroupColor}
                            onSetGroupPinned={onSetTabGroupPinned}
                            activeProjectId={activeProjectId}
                            onGoToChatProject={onGoToChatProject}
                            projects={projects}
                            navigate={navigate}
                            setTabColor={setTabColor}
                            openRenameDialog={openRenameDialog}
                            updateSession={updateSession}
                            exportTranscript={exportTranscript}
                            setDeleteTarget={setDeleteTarget}
                            onSelectTerminal={terminalId => {
                              /*
                               * FAS-107 P2: parity con el `onSelectChat`
                               * de abajo. Un terminal miembro de un split
                               * NO se saca a `/terminals/:id` — eso lo
                               * agrandaba a pantalla completa y dejaba al
                               * usuario en un "tab invisible" fuera del
                               * strip. En su lugar seteamos el terminal
                               * como el `activeChatId` del grupo (los
                               * grupos aceptan term_* ids) y navegamos al
                               * grupo, para que el split renderice con
                               * ese panel enfocado.
                               */
                              setSelectionAnchorId(terminalId)
                              if (setTabGroupActiveChat) {
                                flushSync(() => {
                                  setTabGroupActiveChat(item.group.id, terminalId)
                                })
                              }
                              navigate(`/agents/${item.group.id}`)
                            }}
                            onCloseTerminal={onCloseTerminal}
                            onRemoveTerminalFromSplit={onRemoveTerminalFromSplit}
                            onRenameTerminal={onRenameTerminal}
                            onToggleTerminalOrganizeLabel={
                              onToggleTerminalOrganizeLabel
                            }
                            onMoveTerminalToProject={onMoveTerminalToProject}
                            onSelectChat={chatId => {
                              /*
                               * Chat hijo del split: en vez de abrir el
                               * chat como tab individual, seteamos ese
                               * chat como el activo del grupo y navegamos
                               * al grupo. Así el split se abre con ese
                               * panel enfocado — no un tab suelto.
                               *
                               * `flushSync` fuerza que el patch del
                               * `activeChatId` se aplique ANTES del
                               * navigate, si no el shell renderiza un
                               * primer frame con el activeChildId viejo
                               * (chat previamente seleccionado del split)
                               * y sólo al siguiente commit muestra el
                               * chat correcto — se ve como si el primer
                               * click abriera el chat equivocado.
                               */
                              setSelectionAnchorId(chatId)
                              if (setTabGroupActiveChat) {
                                flushSync(() => {
                                  setTabGroupActiveChat(item.group.id, chatId)
                                })
                              }
                              navigate(`/agents/${item.group.id}`)
                            }}
                          />
                        )
                      }
                      if (item.kind === 'terminal') {
                        return (
                          <SidebarTerminalRow
                            key={item.id}
                            terminal={item.terminal}
                            // FAS-107: the row lights up whether you're
                            // on the terminal's solo route (URL matches
                            // `activeTerminalId`) or the terminal is the
                            // focused pane of a split (URL is
                            // `/agents/:groupId` and `activeGroupChildId`
                            // resolves to this terminal). Matches the way
                            // chat children of a split highlight.
                            active={
                              item.id === activeTerminalId ||
                              item.id === activeGroupChildId
                            }
                            projects={projects}
                            colorValue={tabColors[item.id]}
                            onOpen={id => {
                              openSessionTab(id)
                              navigate(`/terminals/${id}`)
                            }}
                            onClose={onCloseTerminal}
                            onMoveToProject={onMoveTerminalToProject}
                            onRename={onRenameTerminal}
                            onTogglePin={id =>
                              onToggleTerminalOrganizeLabel?.(id, 'pinned')
                            }
                            onToggleArchive={id =>
                              onToggleTerminalOrganizeLabel?.(id, 'archive')
                            }
                            onSetColor={(id, color) => setTabColor(id, color)}
                          />
                        )
                      }
                      const chat = item.session
                      const isSelected = selectedSessionIds.has(item.id)
                      const selecting = selectedSessionIds.size > 0
                      const tabColor = tabColors[item.id]
                      return (
                        <li key={item.id}>
                          <div
                            className={cn(
                              'hover:bg-sidebar-accent/45 group grid grid-cols-[minmax(0,1fr)_2rem] items-center rounded-md px-2 py-1.5',
                              item.id === sessionId &&
                                !isSelected &&
                                'bg-sidebar-accent/55',
                              isSelected && 'bg-sidebar-accent'
                            )}
                            onContextMenu={event => {
                              event.preventDefault()
                              setThreadMenuOpenId(item.id)
                            }}
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              {/* One leading mark. The idle check drops when a
                                  pin or a CLI/Slack source already identifies
                                  the row. Multi-select still uses this slot. */}
                              {selecting ||
                              (chat.organizeLabel !== 'pinned' &&
                                chat.source !== 'slack' &&
                                !isExternalAgentKind(chat.source)) ? (
                                <button
                                  type="button"
                                  className={cn(
                                    'grid size-4 shrink-0 place-items-center',
                                    (isSelected || selecting) &&
                                      'rounded-[4px] border',
                                    isSelected
                                      ? 'border-primary bg-primary text-primary-foreground'
                                      : selecting
                                        ? 'border-muted-foreground/45 bg-background'
                                        : null
                                  )}
                                  aria-label={
                                    isSelected
                                      ? `Deselect ${chat.title || 'chat'}`
                                      : `Select ${chat.title || 'chat'}`
                                  }
                                  aria-pressed={isSelected}
                                  onClick={(
                                    event: MouseEvent<HTMLButtonElement>
                                  ) => {
                                    event.preventDefault()
                                    event.stopPropagation()
                                    if (event.shiftKey) {
                                      selectSessionRange(
                                        orderedRenderedSessionIds,
                                        item.id
                                      )
                                      return
                                    }
                                    toggleSessionSelected(item.id)
                                  }}
                                >
                                  {isSelected ? (
                                    <Check
                                      className="size-2.5"
                                      strokeWidth={3}
                                    />
                                  ) : selecting ? null : (
                                    <SessionStatusIcon
                                      status={
                                        chat.status === 'awaiting_approval' ||
                                        activityBySessionId[item.id]?.pendingApproval
                                          ? 'awaiting_approval'
                                          : activityBySessionId[item.id]?.runActive
                                            ? 'running'
                                            : chat.status
                                      }
                                    />
                                  )}
                                </button>
                              ) : chat.organizeLabel === 'pinned' ? (
                                <span
                                  aria-hidden
                                  className="grid size-4 shrink-0 place-items-center"
                                >
                                  <Pin
                                    aria-label="Pinned"
                                    className="text-zinc-400 size-3"
                                    fill="currentColor"
                                  />
                                </span>
                              ) : null}
                              <button
                                type="button"
                                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                                onClick={(
                                  event: MouseEvent<HTMLButtonElement>
                                ) => {
                                  if (event.shiftKey) {
                                    event.preventDefault()
                                    selectSessionRange(
                                      orderedRenderedSessionIds,
                                      item.id
                                    )
                                    return
                                  }
                                  if (event.metaKey || event.ctrlKey) {
                                    event.preventDefault()
                                    toggleSessionSelected(item.id)
                                    return
                                  }
                                  if (selecting) {
                                    toggleSessionSelected(item.id)
                                    return
                                  }
                                  setSelectionAnchorId(item.id)
                                  void navigateToSession({
                                    id: item.id,
                                    openSessionTab,
                                    prefetchSessionMessages,
                                    navigate
                                  })
                                }}
                              >
                              {!selecting &&
                              chat.organizeLabel !== 'pinned' &&
                              (chat.source === 'slack' ||
                                isExternalAgentKind(chat.source)) ? (
                                <SessionSourceIcon
                                  source={chat.source}
                                  label={chat.sourceLabel}
                                />
                              ) : null}
                              {tabColor ? (
                                <span
                                  className="size-2 shrink-0 rounded-full border border-black/10"
                                  style={{ backgroundColor: tabColor }}
                                  aria-hidden
                                />
                              ) : null}
                              <SidebarMarqueeTitle
                                text={chat.title || 'Untitled'}
                              />
                              </button>
                            </div>
                            <div className="relative h-6 w-8 justify-self-end">
                              <span
                                className={cn(
                                  'text-muted-foreground/70 pointer-events-none absolute inset-0 flex items-center justify-end pr-0.5 text-[11px] transition-opacity',
                                  threadMenuOpenId === item.id
                                    ? 'opacity-0'
                                    : 'opacity-100 group-hover:opacity-0'
                                )}
                              >
                                {attentionIds.has(item.id) ? (
                                  <UnreadDot />
                                ) : (
                                  relativeTime(
                                    chat.lastMessageAt || chat.updatedAt
                                  )
                                )}
                              </span>
                              <Popover
                                open={threadMenuOpenId === item.id}
                                onOpenChange={open => {
                                  setThreadMenuOpenId(open ? item.id : null)
                                }}
                              >
                                <PopoverTrigger asChild>
                                  <button
                                    type="button"
                                    className={cn(
                                      // Mismo estilo que el ⋯ del grupo y del chat hijo:
                                      // botón chico (~18px) con p-0.5, centrado vertical
                                      // dentro del slot para alinearse con el ícono de status
                                      // de la izquierda en la misma guía horizontal.
                                      'text-muted-foreground hover:text-foreground hover:bg-muted absolute right-0 inset-y-0 my-auto inline-flex items-center justify-center rounded-md p-0.5',
                                      threadMenuOpenId === item.id
                                        ? 'opacity-100'
                                        : 'opacity-0 group-hover:opacity-100'
                                    )}
                                    aria-label="Thread options"
                                  >
                                    <MoreHorizontal className="size-3.5" />
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent
                                  align="start"
                                  className="w-52 p-1.5"
                                >
                                  <SessionActionsMenu
                                    session={chat}
                                    projects={projects}
                                    tabColor={tabColor || null}
                                    onRename={() => {
                                      setThreadMenuOpenId(null)
                                      openRenameDialog(chat)
                                    }}
                                    onTogglePin={() => {
                                      setThreadMenuOpenId(null)
                                      void updateSession(chat, {
                                        organizeLabel:
                                          chat.organizeLabel === 'pinned'
                                            ? null
                                            : 'pinned'
                                      })
                                    }}
                                    onMoveToProject={projectId => {
                                      setThreadMenuOpenId(null)
                                      void updateSession(chat, { projectId })
                                    }}
                                    onSetTabColor={color => {
                                      setTabColor(item.id, color)
                                      setThreadMenuOpenId(null)
                                    }}
                                    onExport={() => {
                                      setThreadMenuOpenId(null)
                                      void exportTranscript(chat)
                                    }}
                                    onInspect={() => {
                                      setThreadMenuOpenId(null)
                                      navigate(
                                        `/agents/${item.id}?inspect=1`
                                      )
                                    }}
                                    onArchive={() => {
                                      setThreadMenuOpenId(null)
                                      const nextLabel =
                                        chat.organizeLabel === 'archive'
                                          ? null
                                          : 'archive'
                                      void updateSession(chat, {
                                        organizeLabel: nextLabel
                                      })
                                      if (nextLabel === 'archive') {
                                        setCollapsedSidebarSections(
                                          current => ({
                                            ...current,
                                            archive: false
                                          })
                                        )
                                      }
                                    }}
                                    onDelete={() => {
                                      setThreadMenuOpenId(null)
                                      setDeleteTarget(chat)
                                    }}
                                    onDuplicate={() => setThreadMenuOpenId(null)}
                                    onContinueIn={() => setThreadMenuOpenId(null)}
                                  />
                                </PopoverContent>
                              </Popover>
                            </div>
                          </div>
                        </li>
                      )
                    })}
                    {remaining > 0 ? (
                      <li>
                        <button
                          type="button"
                          className="text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground w-full rounded-md px-2 py-1 text-left text-[12px]"
                          onClick={() =>
                            setVisibleBySection(current => ({
                              ...current,
                              [section.id]: limit + SECTION_PAGE_SIZE
                            }))
                          }
                        >
                          Load more
                          <span className="text-muted-foreground/70">
                            {' '}
                            · {remaining} remaining
                          </span>
                        </button>
                      </li>
                    ) : null}
                  </ul>
                )}
              </div>
            )
          })
        )}
      </div>
    </ScrollArea>
  )
}

/**
 * Memoized: the parent re-renders on every streamed token (chat store in
 * a root context); this list only needs to repaint when sessions,
 * selection, or activity flags change.
 */
export const SidebarSessionList = memo(SidebarSessionListInner, (prev, next) => {
  // Shallow compare, but record which prop broke memoization so the perf
  // harness (`props.SidebarSessionList.<name>`) shows what still churns.
  let equal = true
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]) as Set<
    keyof SidebarSessionListProps
  >
  for (const key of keys) {
    if (!Object.is(prev[key], next[key])) {
      perfCount(`props.SidebarSessionList.${String(key)}`)
      equal = false
    }
  }
  return equal
})

/**
 * Item de grupo de split view en el sidebar. Se pinta como una fila con
 * chevron collapsible; los chats hijos aparecen anidados debajo con una
 * indent y una línea vertical sutil (Arc/Notion style). La memoria de
 * expand/collapse es local — cada grupo recuerda si está abierto o
 * cerrado durante la vida del componente.
 */
function SidebarGroupItem({
  group,
  children: groupChildren,
  activeId,
  activeChildId,
  openGroupId = null,
  activityBySessionId,
  tabColors,
  selectedSessionIds,
  attentionIds,
  onSelectGroup,
  onRenameGroup,
  onDissolveGroup,
  onCloseGroup,
  onSelectChat,
  onSelectTerminal,
  onCloseTerminal,
  onRemoveTerminalFromSplit,
  onRenameTerminal,
  onToggleTerminalOrganizeLabel,
  onMoveTerminalToProject,
  onSetGroupColor,
  onSetGroupPinned,
  activeProjectId,
  onGoToChatProject,
  projects,
  navigate,
  setTabColor,
  openRenameDialog,
  updateSession,
  exportTranscript,
  setDeleteTarget
}: {
  group: import('@sandwalk/agent-ui-core').SessionGroup
  children: GroupChild[]
  activeId: string | null
  activeChildId: string | null
  openGroupId?: string | null
  activityBySessionId: SessionActivityMap
  tabColors: Record<string, string>
  selectedSessionIds: Set<string>
  attentionIds: ReadonlySet<string>
  onSelectGroup?: (groupId: string) => void
  onRenameGroup?: (group: import('@sandwalk/agent-ui-core').SessionGroup) => void
  onDissolveGroup?: (groupId: string) => void
  /** X4.2b: cerrar el chip del grupo del strip (asimetría §3.2). El
   *  grupo sigue existiendo, solo desaparece del strip. */
  onCloseGroup?: (groupId: string) => void
  onSelectChat: (chatId: string) => void
  /** FAS-107: click a terminal child of the split → open its solo route. */
  onSelectTerminal: (terminalId: string) => void
  onCloseTerminal?: (terminalId: string) => void
  onRemoveTerminalFromSplit?: (terminalId: string) => void
  onRenameTerminal?: (terminalId: string) => void
  onToggleTerminalOrganizeLabel?: (
    terminalId: string,
    label: 'pinned' | 'archive'
  ) => void | Promise<void>
  onMoveTerminalToProject?: (
    terminalId: string,
    projectId: string | null
  ) => void | Promise<void>
  onSetGroupColor?: (groupId: string, color: string | null) => void
  onSetGroupPinned?: (groupId: string, pinned: boolean) => void
  activeProjectId: string | null
  onGoToChatProject?: (chat: AgentSession) => void
  projects: AgentProject[]
  navigate: NavigateFunction
  setTabColor: (id: string, color: string | null) => void
  openRenameDialog: (target: AgentSession) => void
  updateSession: (
    target: AgentSession,
    changes: Parameters<LocalAgentClient['updateSession']>[1]
  ) => void | Promise<void>
  exportTranscript: (target: AgentSession) => void | Promise<void>
  setDeleteTarget: Dispatch<SetStateAction<AgentSession | null>>
}) {
  const [openChildMenuId, setOpenChildMenuId] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  // Dispara el modal destructivo compartido con la strip.
  const [dissolveConfirmOpen, setDissolveConfirmOpen] = useState(false)
  // Por defecto los splits arrancan CERRADOS en el sidebar (sin importar
  // cuándo se crearon). Solo si el usuario abrió este grupo alguna vez,
  // se restaura abierto en próximos renders. Ver `lib/sidebar-group-expanded`.
  const [expanded, setExpandedState] = useState(() =>
    isSidebarGroupExpanded(group.id)
  )
  const setExpanded = (next: boolean | ((current: boolean) => boolean)) => {
    setExpandedState(current => {
      const value = typeof next === 'function' ? next(current) : next
      setSidebarGroupExpanded(group.id, value)
      return value
    })
  }
  // El name es siempre no-vacío ahora (auto "Group N" al crear, o custom
  // tras rename). El badge con la cuenta de chats vive aparte, al lado.
  const label = group.name || `Group`
  const memberCount = group.itemIds.length
  const groupActive = groupRowSelected({
    groupId: group.id,
    activeId,
    openGroupId,
    childIds: groupChildren.map(child => child.id)
  })
  // FAS-107 · Fase 1a · attention unificado: cualquier hijo (chat o
  // terminal) con atención pendiente enciende el dot azul del grupo.
  // Antes se filtraba solo `chat` porque los terminales vivían en un
  // bus paralelo; hoy comparten el mismo Set.
  const chatChildren = groupChildren.flatMap(child =>
    child.kind === 'chat' ? [child.session] : []
  )
  const groupUnread = groupChildren.some(child => attentionIds.has(child.id))

  return (
    <li>
      <div
        className={cn(
          'hover:bg-sidebar-accent/45 group/gr grid grid-cols-[minmax(0,1fr)_auto] items-center rounded-md px-2 py-1.5',
          // El chip del grupo se ilumina tanto cuando el grupo es la ruta
          // directa (`groupActive`) como cuando el foco está en cualquier
          // chat hijo (`activeInside`). Así el usuario siempre tiene un
          // ancla visual en el sidebar sobre "dónde estoy".
          groupActive && 'bg-sidebar-accent/55'
        )}
        onContextMenu={event => {
          event.preventDefault()
          setMenuOpen(true)
        }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {/* FAS-107: pin en slot uniforme `size-4` con
              `place-items-center` para alineación vertical con las
              filas de chat y terminal en la sección Pinned. */}
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
            onClick={() => onSelectGroup?.(group.id)}
          >
            <span
              aria-hidden
              className="grid size-4 shrink-0 place-items-center"
            >
              {group.pinned ? (
                <Pin
                  aria-label="Pinned"
                  className="text-zinc-400 size-3"
                  fill="currentColor"
                />
              ) : (
                <Columns2 className="size-3.5" />
              )}
            </span>
            {/*
              Badge de conteo solo cuando el split ya está armado.
              Mientras está pending (1 chat + picker abierto), no lo
              mostramos — decir "1" confunde: el split todavía se está
              creando.
            */}
            {!group.isPending ? (
              <span
                className="bg-muted text-foreground/70 inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded px-1 text-[10px] font-semibold tabular-nums"
                aria-label={`${memberCount} panels`}
              >
                {memberCount}
              </span>
            ) : null}
            {group.color ? (
              <span
                className="size-2 shrink-0 rounded-full border border-black/10"
                style={{ backgroundColor: group.color }}
                aria-hidden
              />
            ) : null}
            <SidebarMarqueeTitle text={label} />
          </button>
        </div>
        <div className="flex h-6 items-center justify-end gap-1 justify-self-end">
          {groupUnread && !menuOpen ? (
            <span className="pointer-events-none flex items-center">
              <UnreadDot />
            </span>
          ) : null}
        {/* Chevron stays at the trailing edge so it stays clickable.
            The unread dot sits just before it instead of underneath. */}
        <Popover open={menuOpen} onOpenChange={setMenuOpen}>
          {/* No tooltip here: Radix tooltips also open on focus, and each
              list click moved focus through this anchor, so "Expand split"
              popped and closed on every click. The title attribute keeps
              the hint without the flash. */}
          <PopoverAnchor asChild>
            <button
              type="button"
              aria-expanded={expanded}
              aria-label={expanded ? `Collapse ${label}` : `Expand ${label}`}
              title={expanded ? 'Collapse split' : 'Expand split'}
              className="text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center justify-center rounded-md p-0.5"
              onClick={event => {
                event.stopPropagation()
                setExpanded(v => !v)
              }}
            >
              <ChevronDown
                className={cn('size-3.5', !expanded && '-rotate-90')}
              />
            </button>
          </PopoverAnchor>
          <PopoverContent align="end" className="w-52 p-1">
            {onRenameGroup ? (
              <>
                <button
                  type="button"
                  className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px]"
                  onClick={() => {
                    setMenuOpen(false)
                    onRenameGroup(group)
                  }}
                >
                  Rename split…
                </button>
                <div className="border-border/60 my-1 border-t" />
              </>
            ) : null}
            {/* FAS-107 Q8: pinear splits — mismo comportamiento que chats
                y terminales (van al cluster pinneado del strip y a la
                sección Pinned del sidebar). */}
            {onSetGroupPinned ? (
              <>
                <button
                  type="button"
                  className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px]"
                  onClick={() => {
                    setMenuOpen(false)
                    onSetGroupPinned(group.id, !group.pinned)
                  }}
                >
                  <Pin className="size-3.5" />
                  {group.pinned ? 'Unpin' : 'Pin'}
                </button>
                <div className="border-border/60 my-1 border-t" />
              </>
            ) : null}
            {onSetGroupColor ? (
              <div className="px-2 py-1.5">
                <div className="text-muted-foreground mb-1 text-[10px] font-semibold uppercase tracking-wide">
                  Color
                </div>
                <TabInlineColorRow
                  value={group.color}
                  onSelect={value => onSetGroupColor(group.id, value)}
                  onClear={() => onSetGroupColor(group.id, null)}
                />
              </div>
            ) : null}
            {(onSetGroupColor || onDissolveGroup || onCloseGroup) ? (
              <div className="border-border/60 my-1 border-t" />
            ) : null}
            {onCloseGroup ? (
              <button
                type="button"
                className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px]"
                onClick={() => {
                  setMenuOpen(false)
                  onCloseGroup(group.id)
                }}
              >
                Close tab
              </button>
            ) : null}
            {onDissolveGroup ? (
              <button
                type="button"
                className="hover:bg-destructive/10 text-destructive flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px]"
                onClick={() => {
                  setMenuOpen(false)
                  setDissolveConfirmOpen(true)
                }}
              >
                <Trash2 className="size-3.5" />
                Delete Split View
              </button>
            ) : null}
          </PopoverContent>
        </Popover>
        </div>
      </div>
      <GroupDissolveDialog
        group={dissolveConfirmOpen ? group : null}
        chats={chatChildren}
        onCancel={() => setDissolveConfirmOpen(false)}
        onConfirm={() => {
          setDissolveConfirmOpen(false)
          onDissolveGroup?.(group.id)
        }}
      />
      {expanded ? (
        <ul
          // Línea vertical de la sub-lista con contraste medio:
          // `border-foreground/40` es un gris que se adapta al modo
          // (dark/light) y contrasta más que `border-border` — que en dark
          // queda casi invisible contra el fondo del sidebar.
          className="border-foreground/20 ml-3 mt-0.5 space-y-px border-l pl-2"
        >
          {groupChildren.map(child => {
            // FAS-107: terminal children of a split render as a compact
            // row with the orange square-terminal icon. Everything else
            // (active highlight, indent, sub-row action menu) matches
            // the chat child so the visual weight stays symmetric.
            if (child.kind === 'terminal') {
              const term = child.terminal
              const active = splitChildSelected({
                groupId: group.id,
                openGroupId,
                childId: term.id,
                activeId,
                activeChildId
              })
              const tabColor = tabColors[term.id]
              return (
                <SidebarSplitTerminalChild
                  key={term.id}
                  terminal={term}
                  active={active}
                  tabColor={tabColor || null}
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onOpen={() => onSelectTerminal(term.id)}
                  onRename={onRenameTerminal}
                  onTogglePin={
                    onToggleTerminalOrganizeLabel
                      ? id =>
                          void onToggleTerminalOrganizeLabel(id, 'pinned')
                      : undefined
                  }
                  onToggleArchive={
                    onToggleTerminalOrganizeLabel
                      ? id =>
                          void onToggleTerminalOrganizeLabel(id, 'archive')
                      : undefined
                  }
                  onMoveToProject={onMoveTerminalToProject}
                  onSetColor={color => setTabColor(term.id, color)}
                  // X4.4: en el sidebar, viendo un terminal DENTRO de
                  // un split, la acción "Delete" hoy sacaba el
                  // terminal del disco (destructivo real). Ahora usa
                  // el handler no destructivo que solo lo quita del
                  // split — mismo patrón que los chats en la misma
                  // posición (SplitChildActionsMenu distingue delete
                  // real de remove-from-split).
                  onDelete={onRemoveTerminalFromSplit ?? onCloseTerminal}
                />
              )
            }
            const chat = child.session
            // El chat "activo" dentro del grupo puede ser el `activeChildId`
            // (si estás en la ruta del grupo con foco en este chat) o el
            // `activeId` global si por alguna razón la ruta apunta al chat
            // suelto — ambos escenarios se marcan igual visualmente.
            const active = splitChildSelected({
              groupId: group.id,
              openGroupId,
              childId: chat.id,
              activeId,
              activeChildId
            })
            const isSelected = selectedSessionIds.has(chat.id)
            const tabColor = tabColors[chat.id]
            const menuOpenForChat = openChildMenuId === chat.id
            return (
              <li key={chat.id}>
                <div
                  className={cn(
                    // Mismo layout que un chat suelto del sidebar: grid con
                    // slot reservado a la derecha para el ⋯, px-2 py-1.5 y
                    // gap-1.5. Así los hijos del split se leen con el mismo
                    // peso visual que los chats libres, no como una
                    // sub-lista comprimida.
                    'group/child hover:bg-sidebar-accent/45 grid w-full min-w-0 grid-cols-[minmax(0,1fr)_2rem] items-center rounded-md px-2 py-1.5',
                    active && !isSelected && 'bg-sidebar-accent/55',
                    isSelected && 'bg-sidebar-accent'
                  )}
                  onContextMenu={event => {
                    event.preventDefault()
                    setOpenChildMenuId(chat.id)
                  }}
                >
                  <button
                    type="button"
                    className="flex min-w-0 items-center gap-1.5 text-left"
                    onClick={() => onSelectChat(chat.id)}
                  >
                    <span className="grid size-3.5 shrink-0 place-items-center">
                      {chat.source === 'slack' || isExternalAgentKind(chat.source) ? (
                        <SessionSourceIcon
                          source={chat.source}
                          label={chat.sourceLabel}
                        />
                      ) : (
                        <SessionStatusIcon
                          status={
                            chat.status === 'awaiting_approval' ||
                            activityBySessionId[chat.id]?.pendingApproval
                              ? 'awaiting_approval'
                              : activityBySessionId[chat.id]?.runActive
                                ? 'running'
                                : chat.status
                          }
                        />
                      )}
                    </span>
                    {tabColor ? (
                      <span
                        className="size-2 shrink-0 rounded-full border border-black/10"
                        style={{ backgroundColor: tabColor }}
                        aria-hidden
                      />
                    ) : null}
                    <SidebarMarqueeTitle text={chat.title || 'Untitled'} />
                  </button>
                  <div className="relative h-6 w-8 justify-self-end">
                  {attentionIds.has(chat.id) && !menuOpenForChat ? (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-end pr-0.5 group-hover/child:opacity-0">
                      <UnreadDot />
                    </span>
                  ) : null}
                  <Popover
                    open={menuOpenForChat}
                    onOpenChange={open =>
                      setOpenChildMenuId(open ? chat.id : null)
                    }
                  >
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        aria-label="Chat options"
                        className={cn(
                          'text-muted-foreground hover:text-foreground hover:bg-muted absolute right-0 inset-y-0 my-auto inline-flex items-center justify-center rounded-md p-0.5 transition-opacity',
                          menuOpenForChat
                            ? 'opacity-100'
                            : 'opacity-0 group-hover/child:opacity-100'
                        )}
                        onClick={event => event.stopPropagation()}
                      >
                        <MoreHorizontal className="size-3.5" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-52 p-1.5"
                    >
                      <SplitChildActionsMenu
                        chat={chat}
                        projects={projects}
                        tabColor={tabColor || null}
                        activeProjectId={activeProjectId}
                        onClose={() => setOpenChildMenuId(null)}
                        onRename={() => openRenameDialog(chat)}
                        onMoveToProject={projectId =>
                          void updateSession(chat, { projectId })
                        }
                        onSetTabColor={color => setTabColor(chat.id, color)}
                        onExport={() => void exportTranscript(chat)}
                        onInspect={() =>
                          navigate(`/agents/${chat.id}?inspect=1`)
                        }
                        onArchive={() =>
                          void updateSession(chat, {
                            organizeLabel:
                              chat.organizeLabel === 'archive'
                                ? null
                                : 'archive'
                          })
                        }
                        onDelete={() => setDeleteTarget(chat)}
                        onGoToProject={() => onGoToChatProject?.(chat)}
                      />
                    </PopoverContent>
                  </Popover>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      ) : null}
    </li>
  )
}

/**
 * Menú de acciones para un chat que vive dentro de un split view.
 *
 * Dos variantes según el proyecto activo:
 *
 *  - **Nativo** (el chat pertenece al proyecto activo, o estamos en
 *    "All projects"): menú completo — Rename, Move to project, Color,
 *    Export, Inspect, Archive, Delete. Se saca **Pin** porque dentro de
 *    un split la jerarquía de pin no tiene sentido.
 *
 *  - **Invitado** (el chat pertenece a otro proyecto): menú limitado —
 *    Rename, Color, Export, Inspect + "Go to project" (te lleva al
 *    proyecto natal del chat). Se sacan las acciones que tocan la
 *    jerarquía del chat (Move, Archive, Delete) porque son responsabilidad
 *    del proyecto dueño; para hacerlas, ir al proyecto original.
 */
function SplitChildActionsMenu({
  chat,
  projects,
  tabColor,
  activeProjectId,
  onClose,
  onRename,
  onMoveToProject,
  onSetTabColor,
  onExport,
  onInspect,
  onArchive,
  onDelete,
  onGoToProject
}: {
  chat: AgentSession
  projects: AgentProject[]
  tabColor: string | null
  activeProjectId: string | null
  onClose: () => void
  onRename: () => void
  onMoveToProject: (projectId: string | null) => void
  onSetTabColor: (color: string | null) => void
  onExport: () => void
  onInspect: () => void
  onArchive: () => void
  onDelete: () => void
  onGoToProject: () => void
}) {
  const isNative =
    activeProjectId === null || chat.projectId === activeProjectId
  const itemBase =
    'hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px]'
  return (
    <>
      <button
        type="button"
        className={itemBase}
        onClick={() => {
          onClose()
          onRename()
        }}
      >
        <Pencil className="size-3.5" />
        Rename chat…
      </button>
      <button
        type="button"
        className={itemBase}
        onClick={() => {
          onClose()
          void duplicateChat(chat)
        }}
      >
        <Copy className="size-3.5" />
        Duplicate chat
      </button>
      {isNative ? (
        <ProjectPicker
          projects={projects}
          value={chat.projectId}
          noneLabel="No project"
          trigger={
            <button type="button" className={itemBase}>
              <Folder className="size-3.5" />
              Move to project…
            </button>
          }
          onChange={projectId => {
            onClose()
            onMoveToProject(projectId)
          }}
        />
      ) : (
        <button
          type="button"
          className={itemBase}
          onClick={() => {
            onClose()
            onGoToProject()
          }}
        >
          <ArrowUpRight className="size-3.5" />
          Go to project
        </button>
      )}
      <div className="border-border/60 my-1 border-t" />
      <div className="text-muted-foreground/80 px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wide">
        Color
      </div>
      <TabInlineColorRow
        value={tabColor}
        onSelect={color => {
          onClose()
          onSetTabColor(color)
        }}
        onClear={() => {
          onClose()
          onSetTabColor(null)
        }}
      />
      <div className="border-border/60 my-1 border-t" />
      <button
        type="button"
        className={itemBase}
        onClick={() => {
          onClose()
          onExport()
        }}
      >
        <Download className="size-3.5" />
        Export transcript
      </button>
      <button
        type="button"
        className={itemBase}
        onClick={() => {
          onClose()
          onInspect()
        }}
      >
        <Search className="size-3.5" />
        Inspect chat
      </button>
      {isNative ? (
        <>
          <button
            type="button"
            className={itemBase}
            onClick={() => {
              onClose()
              onArchive()
            }}
          >
            <Archive className="size-3.5" />
            {chat.organizeLabel === 'archive' ? 'Unarchive' : 'Archive'}
          </button>
          <div className="border-border/60 my-1 border-t" />
          <button
            type="button"
            className={cn(
              itemBase,
              'hover:bg-destructive/10 text-destructive'
            )}
            onClick={() => {
              onClose()
              onDelete()
            }}
          >
            <Trash2 className="size-3.5" />
            Delete
          </button>
        </>
      ) : null}
    </>
  )
}

/**
 * FAS-107: terminal child inside a split-view group in the sidebar.
 * Mirrors `SplitChildActionsMenu` for chats but with the terminal-specific
 * palette (Rename, Pin/Unpin, Set color, Move to project, Archive, Delete).
 * The row layout matches the chat child so a split with mixed panes reads
 * as a single homogeneous sub-list.
 */
function SidebarSplitTerminalChild({
  terminal,
  active,
  tabColor,
  projects,
  activeProjectId: _activeProjectId,
  onOpen,
  onRename,
  onTogglePin,
  onToggleArchive,
  onMoveToProject,
  onSetColor,
  onDelete
}: {
  terminal: TerminalSession
  active: boolean
  tabColor: string | null
  projects: AgentProject[]
  activeProjectId: string | null
  onOpen: () => void
  onRename?: (terminalId: string) => void
  onTogglePin?: (terminalId: string) => void
  onToggleArchive?: (terminalId: string) => void
  onMoveToProject?: (
    terminalId: string,
    projectId: string | null
  ) => void | Promise<void>
  onSetColor: (color: string | null) => void
  onDelete?: (terminalId: string) => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const isPinned = terminal.organizeLabel === 'pinned'
  return (
    <li>
      <div
        className={cn(
          'group/child hover:bg-sidebar-accent/45 grid w-full min-w-0 grid-cols-[minmax(0,1fr)_2rem] items-center rounded-md px-2 py-1.5',
          active && 'bg-sidebar-accent/55'
        )}
        onContextMenu={event => {
          event.preventDefault()
          setMenuOpen(true)
        }}
      >
        <button
          type="button"
          className="flex min-w-0 items-center gap-1.5 text-left"
          onClick={onOpen}
        >
          {isPinned ? (
            <Pin
              aria-label="Pinned"
              className="text-zinc-400 size-3.5 shrink-0"
              fill="currentColor"
            />
          ) : (
            <TerminalTypeIcon terminalId={terminal.id} />
          )}
          {tabColor ? (
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full border border-black/10"
              style={{ backgroundColor: tabColor }}
            />
          ) : null}
          <SidebarMarqueeTitle text={terminal.title || 'Terminal'} />
        </button>
        <div className="relative h-6 w-8 justify-self-end">
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Terminal options"
                className={cn(
                  'text-muted-foreground hover:text-foreground hover:bg-muted absolute inset-y-0 right-0 my-auto inline-flex items-center justify-center rounded-md p-0.5 transition-opacity',
                  menuOpen
                    ? 'opacity-100'
                    : 'opacity-0 group-hover/child:opacity-100'
                )}
                onClick={event => event.stopPropagation()}
              >
                <MoreHorizontal className="size-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-52 p-1.5">
              <TerminalActionsMenu
                terminal={terminal}
                projects={projects}
                tabColor={tabColor}
                onRename={() => {
                  setMenuOpen(false)
                  onRename?.(terminal.id)
                }}
                onTogglePin={() => {
                  setMenuOpen(false)
                  onTogglePin?.(terminal.id)
                }}
                onMoveToProject={projectId => {
                  setMenuOpen(false)
                  void onMoveToProject?.(terminal.id, projectId)
                }}
                onSetTabColor={color => {
                  setMenuOpen(false)
                  onSetColor(color)
                }}
                onArchive={() => {
                  setMenuOpen(false)
                  onToggleArchive?.(terminal.id)
                }}
                onDelete={() => {
                  setMenuOpen(false)
                  onDelete?.(terminal.id)
                }}
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </li>
  )
}

