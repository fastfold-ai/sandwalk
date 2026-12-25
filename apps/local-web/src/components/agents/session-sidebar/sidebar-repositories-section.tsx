import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentRepository, AgentSession } from '@sandwalk/agent-ui-core'
import { ChevronDown, ChevronRight, Folder, Plus } from 'lucide-react'
import { memo, useEffect, useMemo, useState } from 'react'

import {
  type SidebarChatActions,
  SidebarChatRow} from '@/components/agents/session-sidebar/sidebar-chat-row'
import { useSessionTabColors } from '@/components/agents/session-tab-colors'
import { useCodingFeatures } from '@/hooks/useCodingFeatures'
import { useDraftRepository } from '@/lib/draft-repository'
import { cn } from '@/lib/utils'

const CHATS_SHOWN = 5

/** A chat listed under a repository should not also sit in Today or Yesterday. */
export function chatListedUnderRepository(
  chat: AgentSession,
  repositoryPaths: ReadonlySet<string>
): boolean {
  const folder = chat.worktreePath || chat.workspacePath
  return Boolean(folder && repositoryPaths.has(folder))
}

/**
 * Repositories as their own section of the sidebar, each with the chats
 * that run in it. A chat belongs to a repository when its working folder is
 * that repository; chats started from scratch are not listed here.
 *
 * Hidden unless coding features are on and at least one repository exists.
 */
export const SidebarRepositoriesSection = memo(
  function SidebarRepositoriesSection({
    client,
    chats,
    activeSessionId,
    onOpenChat,
    onNewChat,
    chatActions,
    unreadOnly = false
  }: {
    client: LocalAgentClient
    /** Chats in the current sidebar scope, newest first. */
    chats: AgentSession[]
    activeSessionId: string | null
    onOpenChat: (sessionId: string) => void
    /** Start a new chat; the repository is already set as the draft's. */
    onNewChat: () => void
    /** Same row actions as chats in Today and Yesterday. */
    chatActions?: Omit<SidebarChatActions, 'orderedIds' | 'tabColor'>
    unreadOnly?: boolean
  }) {
    const { tabColors } = useSessionTabColors()
    const enabled = useCodingFeatures(client)
    const draftRepositoryId = useDraftRepository(
      state => state.repository?.id ?? null
    )
    const setDraftRepository = useDraftRepository(state => state.setRepository)
    const [repositories, setRepositories] = useState<AgentRepository[]>([])
    const [collapsed, setCollapsed] = useState(false)
    const [openIds, setOpenIds] = useState<Record<string, boolean>>({})
    const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})

    // Reload when the draft's repository changes: picking or adding one in
    // the composer is how a repository first shows up here.
    useEffect(() => {
      if (!enabled) return
      let cancelled = false
      client
        .listRepositories()
        .then(rows => {
          if (!cancelled) setRepositories(rows)
        })
        .catch(() => {
          if (!cancelled) setRepositories([])
        })
      return () => {
        cancelled = true
      }
    }, [client, draftRepositoryId, enabled])

    const chatsByPath = useMemo(() => {
      const byPath = new Map<string, AgentSession[]>()
      for (const chat of chats) {
        if (!chat.workspacePath) continue
        const list = byPath.get(chat.workspacePath)
        if (list) list.push(chat)
        else byPath.set(chat.workspacePath, [chat])
      }
      return byPath
    }, [chats])

    if (!enabled || repositories.length === 0) return null

    return (
      <div className="space-y-0.5">
        <button
          type="button"
          className="text-muted-foreground/80 hover:text-foreground group/sec flex w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-left text-[12px]"
          aria-expanded={!collapsed}
          aria-label={
            collapsed ? 'Expand Repositories' : 'Collapse Repositories'
          }
          onClick={() => setCollapsed(current => !current)}
        >
          <span className="truncate">Repositories</span>
          <span
            className="bg-muted text-foreground/70 inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded px-1 text-[10px] font-semibold tabular-nums"
            aria-hidden
          >
            {repositories.length}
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
            {repositories.map(repository => {
              const repoChats = (chatsByPath.get(repository.path) ?? []).filter(
                chat =>
                  chat.organizeLabel !== 'archive' &&
                  (!unreadOnly ||
                    Boolean(chatActions?.attentionIds.has(chat.id)))
              )
              // Open by default when it holds the chat on screen.
              const holdsActive = repoChats.some(
                chat => chat.id === activeSessionId
              )
              const open = openIds[repository.id] ?? holdsActive
              const shown = expandedIds[repository.id]
                ? repoChats
                : repoChats.slice(0, CHATS_SHOWN)
              const hidden = repoChats.length - shown.length
              return (
                <li key={repository.id}>
                  <div className="group/repo hover:bg-sidebar-accent/50 flex items-center rounded-lg">
                    <button
                      type="button"
                      aria-expanded={open}
                      title={repository.path}
                      className={cn(
                        'text-foreground/80 hover:text-foreground flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-[13px]',
                        !repository.exists && 'opacity-50'
                      )}
                      onClick={() =>
                        setOpenIds(current => ({
                          ...current,
                          [repository.id]: !open
                        }))
                      }
                    >
                      <span className="relative size-3.5 shrink-0">
                        <Folder className="text-muted-foreground size-3.5 group-hover/repo:opacity-0" />
                        <ChevronRight
                          className={cn(
                            'text-muted-foreground absolute inset-0 size-3.5 opacity-0 transition-transform group-hover/repo:opacity-100',
                            open && 'rotate-90'
                          )}
                          aria-hidden
                        />
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {repository.name}
                      </span>
                      {repository.branch ? (
                        <span className="text-muted-foreground max-w-[6rem] shrink-0 truncate text-[11px]">
                          {repository.branch}
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      disabled={!repository.exists}
                      aria-label={`New chat in ${repository.name}`}
                      title={`New chat in ${repository.name}`}
                      className="text-muted-foreground hover:text-foreground mr-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md opacity-0 focus-visible:opacity-100 disabled:hidden group-hover/repo:opacity-100"
                      onClick={() => {
                        setDraftRepository(repository)
                        onNewChat()
                      }}
                    >
                      <Plus className="size-3.5" />
                    </button>
                  </div>
                  {open ? (
                    <ul className="space-y-px pl-5">
                      {shown.map(chat => (
                        <li key={chat.id}>
                          {chatActions ? (
                            <SidebarChatRow
                              chat={chat}
                              active={chat.id === activeSessionId}
                              actions={{
                                ...chatActions,
                                tabColor: tabColors[chat.id],
                                orderedIds: shown.map(item => item.id)
                              }}
                            />
                          ) : (
                            <button
                              type="button"
                              className={cn(
                                'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px]',
                                chat.id === activeSessionId
                                  ? 'bg-sidebar-accent/55 text-foreground'
                                  : 'text-foreground/80 hover:bg-sidebar-accent/50 hover:text-foreground'
                              )}
                              onClick={() => onOpenChat(chat.id)}
                            >
                              <span className="min-w-0 flex-1 truncate">
                                {chat.title || 'Untitled'}
                              </span>
                            </button>
                          )}
                        </li>
                      ))}
                      {repoChats.length === 0 ? (
                        <li className="text-muted-foreground px-2.5 py-1.5 text-[12px]">
                          {repository.exists
                            ? 'No chats here yet.'
                            : 'Folder is missing.'}
                        </li>
                      ) : null}
                      {hidden > 0 ? (
                        <li>
                          <button
                            type="button"
                            className="text-muted-foreground hover:text-foreground w-full rounded-lg px-2.5 py-1.5 text-left text-[12px]"
                            onClick={() =>
                              setExpandedIds(current => ({
                                ...current,
                                [repository.id]: true
                              }))
                            }
                          >
                            Show {hidden} more
                          </button>
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    )
  }
)
