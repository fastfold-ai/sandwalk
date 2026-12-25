import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type {
  AgentMessage,
  AgentPlanCard,
  AgentSession,
  AgentSkill,
  AgentTodo,
  HitlDecision,
  McpServer,
  PendingHitlApproval,
  WorkspaceFile
} from '@sandwalk/agent-ui-core'
import { ArrowDown } from 'lucide-react'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import {
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import { AgentStatusText } from '@/components/agents/AgentStatusText'
import { BuildPlanStatusCard } from '@/components/agents/BuildPlanStatusCard'
import { ChatRowEnterContext } from '@/components/agents/chat-row-enter'
import {
  buildChatTimelineItems,
  type ChatTimelineItem,
  reuseTimelineItems
} from '@/components/agents/chat-transcript-timeline'
import { ChatTranscriptTimelineItem } from '@/components/agents/chat-transcript-timeline-item'
import { ChatTranscriptScrubber } from '@/components/agents/ChatTranscriptScrubber'
import { HitlDecisionCard } from '@/components/agents/hitl/HitlDecisionCard'
import { LiveToolStack } from '@/components/agents/live-tool-stack'
import { MarkdownContent } from '@/components/agents/MarkdownContent'
import { ResponseImages } from '@/components/agents/message-file-preview'
import { TodoListInline } from '@/components/agents/TodoListInline'
import { type TranscriptTool } from '@/components/agents/ToolCard'
import { type TranscriptEntry } from '@/components/agents/transcript'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  CHAT_OLDER_PAGE,
  CHAT_OPEN_TAIL,
  useChatHistoryWindow
} from '@/hooks/useChatHistoryWindow'
import { useStableCallback } from '@/hooks/useStableCallback'
import { chatScrubberEnabled } from '@/lib/chat-scrubber'
import { perfCount } from '@/lib/perf-probe'
import type { SessionChatState } from '@/lib/sessions'
import { cn } from '@/lib/utils'

// Stable empty-array singletons for the ?= defaults below. A fresh `[]`
// per render changes identity, which cascades into MarkdownContent's
// useMemo → new markdown component object → MarkdownCodeBlock unmounts
// → shiki re-runs → height swap → visible jitter.
const EMPTY_PLAN_PATHS: string[] = []
const EMPTY_SKILLS: AgentSkill[] = []
const EMPTY_MCP_SERVERS: McpServer[] = []
const EMPTY_WORKSPACE_FILES: WorkspaceFile[] = []
const EMPTY_MENTION_CHATS: AgentSession[] = []

function isUserRow(item: ChatTimelineItem): boolean {
  return (
    item.kind === 'entry' &&
    item.entry.kind === 'message' &&
    item.entry.message.role === 'user'
  )
}

type ChatTranscriptProps = {
  chatScrollRef: RefObject<HTMLDivElement | null>
  chatEndRef: RefObject<HTMLDivElement | null>
  conversationTimeline: TranscriptEntry[]
  expandedToolRunKeys: Record<string, boolean>
  sessionId: string | null
  client?: LocalAgentClient | null
  onToggleToolRunExpanded: (key: string) => void
  runActive: boolean
  tools: TranscriptTool[]
  runIdByMessageId: Record<string, string>
  usageByRunId: Record<string, { inputTokens: number; outputTokens: number }>
  messages: AgentMessage[]
  copiedMessageId: string | null
  setCopiedMessageId: Dispatch<SetStateAction<string | null>>
  session: AgentSession | null | undefined
  onOpenFile: (path: string) => void
  onBuildPlan?: (plan: AgentPlanCard) => void
  onInterrupt: (() => void) | undefined
  activeRunTools: TranscriptTool[]
  activeRunTodos: AgentTodo[]
  activeBuildPlan?: AgentPlanCard | null
  builtPlanPaths?: string[]
  liveDelta: string
  /** Server status for the active run, e.g. waiting in the capacity queue. */
  liveStatus?: string | null
  /** Edit a past user message and send it again as a new turn. */
  onResendMessage?: (text: string) => void | Promise<void>
  pendingApproval?: PendingHitlApproval | null
  approvalSubmitting?: boolean
  onSubmitApprovals?: (decisions: HitlDecision[]) => void | Promise<void>
  showScrollToBottom: boolean
  onScrollToBottom: () => void
  skills?: AgentSkill[]
  mcpServers?: McpServer[]
  workspaceFiles?: WorkspaceFile[]
  mentionChats?: AgentSession[]
  /** Leave room at the end for a chip floating above the composer. */
  reserveFloatingChip?: boolean
  patchChat?: (
    sessionId: string,
    updater: (prev: SessionChatState) => SessionChatState
  ) => void
}

export function ChatTranscript({
  chatScrollRef,
  chatEndRef,
  conversationTimeline,
  expandedToolRunKeys,
  sessionId,
  client,
  onToggleToolRunExpanded,
  runActive,
  tools,
  runIdByMessageId,
  usageByRunId,
  messages,
  copiedMessageId,
  setCopiedMessageId,
  session,
  onOpenFile,
  onBuildPlan,
  onInterrupt,
  activeRunTools,
  activeRunTodos,
  activeBuildPlan = null,
  builtPlanPaths = EMPTY_PLAN_PATHS,
  liveDelta,
  liveStatus = null,
  onResendMessage,
  pendingApproval = null,
  approvalSubmitting = false,
  onSubmitApprovals,
  showScrollToBottom,
  onScrollToBottom,
  skills = EMPTY_SKILLS,
  mcpServers = EMPTY_MCP_SERVERS,
  workspaceFiles = EMPTY_WORKSPACE_FILES,
  mentionChats = EMPTY_MENTION_CHATS,
  reserveFloatingChip = false,
  patchChat
}: ChatTranscriptProps) {
  perfCount('render.ChatTranscript')
  // Keep item object identity across rebuilds so memoized rows skip work;
  // pin the row callbacks for the same reason (parents recreate them).
  const previousItemsRef = useRef<ReturnType<typeof buildChatTimelineItems>>([])
  const timelineItems = useMemo(() => {
    const next = reuseTimelineItems(
      previousItemsRef.current,
      buildChatTimelineItems(conversationTimeline)
    )
    previousItemsRef.current = next
    return next
  }, [conversationTimeline])
  // Only a row that is new at the end of an already painted chat plays its
  // entrance. Rows read this while they mount, in this same render.
  const rowEnter = useRef({ current: false }).current
  const paintedRef = useRef<{ populated: boolean; lastKey?: string }>({
    populated: false
  })
  const lastItemKey = timelineItems.at(-1)?.key
  rowEnter.current =
    paintedRef.current.populated && lastItemKey !== paintedRef.current.lastKey
  useLayoutEffect(() => {
    paintedRef.current = {
      populated: timelineItems.length > 0,
      lastKey: lastItemKey
    }
  })
  const stableToggleToolRunExpanded = useStableCallback(onToggleToolRunExpanded)
  const stableOpenFile = useStableCallback(onOpenFile)
  const stableBuildPlan = useStableCallback(onBuildPlan)
  const stableInterrupt = useStableCallback(onInterrupt)
  const lastMessageId = messages.at(-1)?.id
  // Deferred: the markdown re-parse of the growing stream renders at low
  // priority so typing/scrolling stays responsive during fast token bursts.
  const deferredDelta = useDeferredValue(liveDelta)
  const hiddenPlanPaths = useMemo(() => {
    const paths = new Set(builtPlanPaths)
    if (activeBuildPlan?.path) paths.add(activeBuildPlan.path)
    return paths
  }, [activeBuildPlan?.path, builtPlanPaths])

  // Status tracks the same cards the user sees, plus any pending tools that
  // arrived without a runId (still rendered via the pending filter).
  const statusTools = useMemo(() => {
    const pending = tools.filter(tool => tool.status === 'pending')
    if (pending.length === 0) return activeRunTools
    const seen = new Set(activeRunTools.map(tool => tool.id))
    const extras = pending.filter(tool => !seen.has(tool.id))
    if (extras.length === 0) return activeRunTools
    return [...activeRunTools, ...extras]
  }, [activeRunTools, tools])

  // Track scroll position so we can hide the top / bottom edge fades when the
  // user is already at that extreme. Radix ScrollArea exposes an inner viewport
  // (`[data-radix-scroll-area-viewport]`) — that's what actually scrolls.
  const [atTop, setAtTop] = useState(true)
  const [atBottom, setAtBottom] = useState(true)
  useEffect(() => {
    const root = chatScrollRef.current
    if (!root) return
    const viewport = root.querySelector<HTMLElement>(
      '[data-radix-scroll-area-viewport]'
    )
    if (!viewport) return
    const update = () => {
      const slack = 1
      setAtTop(viewport.scrollTop <= slack)
      setAtBottom(
        viewport.scrollTop + viewport.clientHeight >=
          viewport.scrollHeight - slack
      )
    }
    update()
    viewport.addEventListener('scroll', update, { passive: true })
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    ro?.observe(viewport)
    return () => {
      viewport.removeEventListener('scroll', update)
      ro?.disconnect()
    }
  }, [chatScrollRef, sessionId, conversationTimeline])

  const olderRef = useRef({
    sessionId: null as string | null,
    complete: false,
    sawMessages: false,
    loading: false
  })
  const [olderComplete, setOlderComplete] = useState(false)
  if (olderRef.current.sessionId !== sessionId) {
    olderRef.current = {
      sessionId,
      complete: false,
      sawMessages: false,
      loading: false
    }
    if (olderComplete) setOlderComplete(false)
  }
  if (
    !olderRef.current.sawMessages &&
    !olderRef.current.loading &&
    messages.length > 0
  ) {
    olderRef.current.sawMessages = true
    const complete = messages.length < CHAT_OPEN_TAIL
    olderRef.current.complete = complete
    if (complete !== olderComplete) setOlderComplete(complete)
  }
  const requestOlder = useStableCallback(() => {
    const state = olderRef.current
    if (!client || !sessionId || !patchChat || state.complete || state.loading) {
      return
    }
    const oldestId = messages[0]?.id
    if (!oldestId) {
      state.complete = true
      setOlderComplete(true)
      return
    }
    state.loading = true
    void client
      .listMessages(sessionId, { before: oldestId, limit: CHAT_OLDER_PAGE })
      .then(page => {
        if (olderRef.current.sessionId !== sessionId) return
        const complete = page.length < CHAT_OLDER_PAGE
        olderRef.current.complete = complete
        setOlderComplete(complete)
        patchChat(sessionId, prev => {
          if (prev.messages[0]?.id !== oldestId) return prev
          const seen = new Set(prev.messages.map(message => message.id))
          const older = page.filter(message => !seen.has(message.id))
          if (older.length === 0) return prev
          return { ...prev, messages: [...older, ...prev.messages] }
        })
      })
      .catch(() => undefined)
      .finally(() => {
        if (olderRef.current.sessionId === sessionId) {
          olderRef.current.loading = false
        }
      })
  })
  const hasMoreAbove = !olderComplete && messages.length >= CHAT_OPEN_TAIL
  const { shown: shownItems, hasMore, jumpToTurn } = useChatHistoryWindow({
    items: timelineItems,
    enabled: chatScrubberEnabled(messages.length),
    sessionId,
    scrollRef: chatScrollRef,
    hasMoreAbove,
    onNeedOlder: requestOlder
  })

  return (
    <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col">
      {/* Top edge fade — hides when scrolled to the top. */}
      <div
        aria-hidden
        className={cn(
          'sandwalk-chat-edge-fade pointer-events-none absolute inset-x-0 top-0 z-10 h-5 bg-gradient-to-b from-background to-transparent transition-opacity duration-150',
          atTop ? 'opacity-0' : 'opacity-100'
        )}
      />
      {/* Bottom edge fade — hides when scrolled to the bottom. */}
      <div
        aria-hidden
        className={cn(
          'sandwalk-chat-edge-fade pointer-events-none absolute inset-x-0 bottom-0 z-10 h-5 bg-gradient-to-t from-background to-transparent transition-opacity duration-150',
          atBottom ? 'opacity-0' : 'opacity-100'
        )}
      />
      <ScrollArea
        ref={chatScrollRef}
        className="chat-scrollbar min-h-0 flex-1"
        data-transcript=""
      >
        <div className="mx-auto flex w-full max-w-[44rem] flex-col px-5 py-6">
          {hasMore ? (
            <p
              className="text-muted-foreground py-3 text-center text-xs"
              data-chat-older=""
            >
              Earlier messages
            </p>
          ) : null}
          <ChatRowEnterContext.Provider value={rowEnter}>
          <div
            className="mb-4 flex min-w-0 flex-1 flex-col gap-y-2 empty:hidden"
            data-chat-rows=""
          >
            {shownItems.map(timelineItem => (
              <ChatTranscriptTimelineItem
                key={timelineItem.key}
                timelineItem={timelineItem}
                sessionId={sessionId}
                client={client}
                expandedToolRunKeys={expandedToolRunKeys}
                onToggleToolRunExpanded={stableToggleToolRunExpanded}
                runActive={runActive}
                tools={tools}
                runIdByMessageId={runIdByMessageId}
                usageByRunId={usageByRunId}
                lastMessageId={lastMessageId}
                copiedMessageId={copiedMessageId}
                setCopiedMessageId={setCopiedMessageId}
                session={session}
                onOpenFile={stableOpenFile}
                onBuildPlan={stableBuildPlan}
                onInterrupt={stableInterrupt}
                hiddenPlanPaths={hiddenPlanPaths}
                skills={skills}
                // Only user rows read these (mention chips). They load
                // after the chat opens, and passing them to every row
                // re-rendered the markdown of the whole history.
                mcpServers={
                  isUserRow(timelineItem) ? mcpServers : EMPTY_MCP_SERVERS
                }
                workspaceFiles={
                  isUserRow(timelineItem)
                    ? workspaceFiles
                    : EMPTY_WORKSPACE_FILES
                }
                mentionChats={mentionChats}
                onResendMessage={onResendMessage}
              />
            ))}
            {runActive && activeBuildPlan ? (
              <div className="fade-in slide-in-from-bottom-1 animate-in mx-auto w-full max-w-[44rem] px-2 duration-150">
                <BuildPlanStatusCard
                  plan={activeBuildPlan}
                  todos={activeRunTodos}
                />
              </div>
            ) : null}
            <LiveToolStack
              tools={activeRunTools}
              runActive={runActive}
              onInterrupt={onInterrupt}
              onOpenFile={stableOpenFile}
              sessionId={sessionId}
            />
            {pendingApproval && onSubmitApprovals ? (
              <div className="fade-in slide-in-from-bottom-1 animate-in mx-auto w-full max-w-[44rem] px-2 duration-150">
                <HitlDecisionCard
                  actionRequests={pendingApproval.actionRequests}
                  reviewConfigs={pendingApproval.reviewConfigs}
                  submitting={approvalSubmitting}
                  onSubmit={onSubmitApprovals}
                />
              </div>
            ) : null}
            {deferredDelta ? (
              <div className="fade-in slide-in-from-bottom-1 animate-in mx-auto w-full max-w-[44rem] px-2 duration-150">
                <MarkdownContent
                  content={deferredDelta}
                  streaming
                  onOpenFile={onOpenFile}
                  workspacePath={session?.workspacePath}
                  skills={skills}
                  mentionChats={mentionChats}
                  className="max-w-full space-y-3 [&_*]:max-w-full"
                />
                {client && sessionId ? (
                  <ResponseImages
                    text={deferredDelta}
                    toolResults={activeRunTools.map(tool => tool.result)}
                    toolImages={activeRunTools.flatMap(tool => tool.images || [])}
                    workspacePath={session?.workspacePath}
                    client={client}
                    sessionId={sessionId}
                    onOpenFile={onOpenFile}
                  />
                ) : null}
              </div>
            ) : null}
            {runActive ? (
              <div className="mx-auto flex w-full max-w-[44rem] items-center px-2 py-2 text-sm">
                {pendingApproval ? (
                  <span className="animate-text-shimmer font-light">
                    Pending approval
                  </span>
                ) : liveStatus && !liveDelta ? (
                  <span
                    className="text-muted-foreground font-light"
                    data-testid="run-live-status"
                  >
                    {liveStatus}
                  </span>
                ) : (
                  <AgentStatusText
                    tools={statusTools}
                    liveDelta={liveDelta}
                  />
                )}
              </div>
            ) : null}
            {activeRunTodos.length > 0 && !activeBuildPlan ? (
              <div className="mx-auto w-full max-w-[44rem] px-2 pt-1">
                <TodoListInline todos={activeRunTodos} />
              </div>
            ) : null}
          </div>
          </ChatRowEnterContext.Provider>
          <div
            ref={chatEndRef}
            aria-hidden
            className={cn(
              'w-full shrink-0',
              // A chip floating over the transcript must not cover the last
              // message's actions when the chat is scrolled to the end.
              reserveFloatingChip ? 'h-8' : 'h-px'
            )}
          />
        </div>
      </ScrollArea>
      <ChatTranscriptScrubber
        messages={messages}
        scrollRef={chatScrollRef}
        onJump={jumpToTurn}
      />
      {showScrollToBottom ? (
        <button
          type="button"
          onClick={() => onScrollToBottom()}
          aria-label="Scroll to latest message"
          title="Scroll to latest message"
          className="bg-background text-foreground border-border/70 absolute bottom-3 left-1/2 z-20 flex size-9 -translate-x-1/2 items-center justify-center rounded-full border shadow-[0_4px_16px_-4px_rgba(0,0,0,0.18)] transition-opacity hover:bg-background dark:shadow-[0_6px_20px_-6px_rgba(0,0,0,0.65)]"
        >
          <ArrowDown className="size-4" />
        </button>
      ) : null}
    </div>
  )
}
