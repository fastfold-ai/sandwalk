import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentProject, AgentSession } from '@sandwalk/agent-ui-core'
import { Check, MoreHorizontal, Pin } from 'lucide-react'
import {
  type Dispatch,
  type MouseEvent,
  type SetStateAction,
  useEffect,
  useRef,
  useState
} from 'react'
import type { NavigateFunction } from 'react-router-dom'

import { isExternalAgentKind } from '@/components/agents/ExternalAgentIcon'
import { SessionActionsMenu } from '@/components/agents/SessionActionsMenu'
import { SessionSourceIcon } from '@/components/agents/SessionSourceIcon'
import { SessionStatusIcon } from '@/components/agents/SessionStatusIcon'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover'
import { navigateToSession } from '@/lib/navigate-session'
import type { SessionActivityMap } from '@/lib/session-activity'
import { relativeTime } from '@/lib/sessions'
import { UNREAD_DOT_COLOR } from '@/lib/sidebar-unread-filter'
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

/** Hover: scroll truncated titles so the full label can be read. */
export function SidebarMarqueeTitle({ text }: { text: string }) {
  const wrapRef = useRef<HTMLSpanElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const revealTimerRef = useRef<number | null>(null)
  const [overflow, setOverflow] = useState(0)
  const [hovering, setHovering] = useState(false)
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

  const durationSec =
    overflow > 0 ? Math.min(13, Math.max(2.6, overflow / 24)) : 0.45
  const easing = 'cubic-bezier(0.35, 0.12, 0.2, 1)'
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
        const duration = Math.min(13, Math.max(2.6, next / 24)) * 1000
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
        className="text-foreground/90 group-hover:text-foreground inline-block whitespace-nowrap text-[13px] leading-4 will-change-transform"
        style={{
          transform:
            hovering && overflow > 0
              ? `translateX(-${overflow}px)`
              : 'translateX(0)',
          transition: hovering ? `transform ${durationSec}s ${easing}` : 'none'
        }}
      >
        {text}
      </span>
    </span>
  )
}

export type SidebarChatActions = {
  projects: AgentProject[]
  navigate: NavigateFunction
  selectedSessionIds: Set<string>
  threadMenuOpenId: string | null
  activityBySessionId: SessionActivityMap
  attentionIds: ReadonlySet<string>
  tabColor?: string
  orderedIds: string[]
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
  setCollapsedSidebarSections: Dispatch<SetStateAction<Record<string, boolean>>>
  setTabColor: (id: string, color: string | null) => void
}

/** One chat in the sidebar, with the same hover menu as every other chat. */
export function SidebarChatRow({
  chat,
  active,
  actions
}: {
  chat: AgentSession
  active: boolean
  actions: SidebarChatActions
}) {
  const isSelected = actions.selectedSessionIds.has(chat.id)
  const selecting = actions.selectedSessionIds.size > 0
  const menuOpen = actions.threadMenuOpenId === chat.id

  return (
    <div
      className={cn(
        'hover:bg-sidebar-accent/45 group grid grid-cols-[minmax(0,1fr)_2rem] items-center rounded-md px-2 py-1.5',
        active && !isSelected && 'bg-sidebar-accent/55',
        isSelected && 'bg-sidebar-accent'
      )}
      onContextMenu={event => {
        event.preventDefault()
        actions.setThreadMenuOpenId(chat.id)
      }}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        {selecting ||
        (chat.organizeLabel !== 'pinned' &&
          chat.source !== 'slack' &&
          !isExternalAgentKind(chat.source)) ? (
          <button
            type="button"
            className={cn(
              'grid size-4 shrink-0 place-items-center',
              (isSelected || selecting) && 'rounded-[4px] border',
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
            onClick={(event: MouseEvent<HTMLButtonElement>) => {
              event.preventDefault()
              event.stopPropagation()
              if (event.shiftKey) {
                actions.selectSessionRange(actions.orderedIds, chat.id)
                return
              }
              actions.toggleSessionSelected(chat.id)
            }}
          >
            {isSelected ? (
              <Check className="size-2.5" strokeWidth={3} />
            ) : selecting ? null : (
              <SessionStatusIcon
                status={
                  chat.status === 'awaiting_approval' ||
                  actions.activityBySessionId[chat.id]?.pendingApproval
                    ? 'awaiting_approval'
                    : actions.activityBySessionId[chat.id]?.runActive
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
              className="size-3 text-zinc-400"
              fill="currentColor"
            />
          </span>
        ) : null}
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          onClick={(event: MouseEvent<HTMLButtonElement>) => {
            if (event.shiftKey) {
              event.preventDefault()
              actions.selectSessionRange(actions.orderedIds, chat.id)
              return
            }
            if (event.metaKey || event.ctrlKey) {
              event.preventDefault()
              actions.toggleSessionSelected(chat.id)
              return
            }
            if (selecting) {
              actions.toggleSessionSelected(chat.id)
              return
            }
            actions.setSelectionAnchorId(chat.id)
            void navigateToSession({
              id: chat.id,
              openSessionTab: actions.openSessionTab,
              prefetchSessionMessages: actions.prefetchSessionMessages,
              navigate: actions.navigate
            })
          }}
        >
          {!selecting &&
          chat.organizeLabel !== 'pinned' &&
          (chat.source === 'slack' || isExternalAgentKind(chat.source)) ? (
            <SessionSourceIcon
              source={chat.source}
              label={chat.sourceLabel}
            />
          ) : null}
          {actions.tabColor ? (
            <span
              className="size-2 shrink-0 rounded-full border border-black/10"
              style={{ backgroundColor: actions.tabColor }}
              aria-hidden
            />
          ) : null}
          <SidebarMarqueeTitle text={chat.title || 'Untitled'} />
        </button>
      </div>
      <div className="relative h-6 w-8 justify-self-end">
        <span
          className={cn(
            'text-muted-foreground/70 pointer-events-none absolute inset-0 flex items-center justify-end pr-0.5 text-[11px] transition-opacity',
            menuOpen ? 'opacity-0' : 'opacity-100 group-hover:opacity-0'
          )}
        >
          {actions.attentionIds.has(chat.id) ? (
            <UnreadDot />
          ) : (
            relativeTime(chat.lastMessageAt || chat.updatedAt)
          )}
        </span>
        <Popover
          open={menuOpen}
          onOpenChange={open => {
            actions.setThreadMenuOpenId(open ? chat.id : null)
          }}
        >
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                'text-muted-foreground hover:text-foreground hover:bg-muted absolute inset-y-0 right-0 my-auto inline-flex items-center justify-center rounded-md p-0.5',
                menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              )}
              aria-label="Thread options"
            >
              <MoreHorizontal className="size-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-52 p-1.5">
            <SessionActionsMenu
              session={chat}
              projects={actions.projects}
              tabColor={actions.tabColor || null}
              onRename={() => {
                actions.setThreadMenuOpenId(null)
                actions.openRenameDialog(chat)
              }}
              onTogglePin={() => {
                actions.setThreadMenuOpenId(null)
                void actions.updateSession(chat, {
                  organizeLabel:
                    chat.organizeLabel === 'pinned' ? null : 'pinned'
                })
              }}
              onMoveToProject={projectId => {
                actions.setThreadMenuOpenId(null)
                void actions.updateSession(chat, { projectId })
              }}
              onSetTabColor={color => {
                actions.setTabColor(chat.id, color)
                actions.setThreadMenuOpenId(null)
              }}
              onExport={() => {
                actions.setThreadMenuOpenId(null)
                void actions.exportTranscript(chat)
              }}
              onInspect={() => {
                actions.setThreadMenuOpenId(null)
                actions.navigate(`/agents/${chat.id}?inspect=1`)
              }}
              onArchive={() => {
                actions.setThreadMenuOpenId(null)
                const nextLabel =
                  chat.organizeLabel === 'archive' ? null : 'archive'
                void actions.updateSession(chat, {
                  organizeLabel: nextLabel
                })
                if (nextLabel === 'archive') {
                  actions.setCollapsedSidebarSections(current => ({
                    ...current,
                    archive: false
                  }))
                }
              }}
              onDelete={() => {
                actions.setThreadMenuOpenId(null)
                actions.setDeleteTarget(chat)
              }}
              onDuplicate={() => actions.setThreadMenuOpenId(null)}
              onContinueIn={() => actions.setThreadMenuOpenId(null)}
            />
          </PopoverContent>
        </Popover>
      </div>
    </div>
  )
}
