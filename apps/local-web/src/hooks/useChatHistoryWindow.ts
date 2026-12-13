import { type RefObject, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

/** First paint of a long chat. Enough to fill the screen, not the whole history. */
export const CHAT_TAIL = 16
/**
 * Older rows mounted per frame after the tail is on screen. The size
 * adapts to how long the last chunk took, so a fast machine finishes the
 * history in a few frames and a slow one never freezes: measured with
 * `pnpm e2e:bench` (long-chat), fixed chunks of 40+ blocked the page
 * 75–150 ms at a time.
 */
export const CHAT_CHUNK = 20
/** Newest rows fetched on open. The rest waits until the user scrolls up. */
export const CHAT_OPEN_TAIL = 32
/** Older rows fetched each time the user reaches the top of what is mounted. */
export const CHAT_OLDER_PAGE = 40
const NEAR_TOP_PX = 480
const NEAR_BOTTOM_PX = 96
const CHAT_CHUNK_MIN = 10
const CHAT_CHUNK_MAX = 160
/** A chunk that fits well inside a frame may grow; one over this shrinks. */
const FAST_CHUNK_MS = 10
const SLOW_CHUNK_MS = 32

export function nextChunkSize(size: number, elapsedMs: number): number {
  if (elapsedMs < FAST_CHUNK_MS) return Math.min(CHAT_CHUNK_MAX, size * 2)
  if (elapsedMs > SLOW_CHUNK_MS) {
    return Math.max(CHAT_CHUNK_MIN, Math.floor(size / 2))
  }
  return size
}

/**
 * Chats the user left scrolled up. Their saved position is an offset into
 * the whole history, so they mount whole; a chat left at the bottom (or
 * never opened) mounts from the newest rows backwards.
 */
const scrolledUpChats = new Set<string>()

/** `useChatScroll` reports where each chat was left. */
export function markChatScrolledUp(sessionId: string, scrolledUp: boolean) {
  if (scrolledUp) scrolledUpChats.add(sessionId)
  else scrolledUpChats.delete(sessionId)
}

function initialCount(sessionId: string | null): number {
  return sessionId && scrolledUpChats.has(sessionId)
    ? Number.POSITIVE_INFINITY
    : CHAT_TAIL
}

function chatViewport(root: HTMLElement | null): HTMLElement | null {
  return (
    root?.querySelector<HTMLElement>('[data-radix-scroll-area-viewport]') ??
    null
  )
}

function turnNode(root: HTMLElement | null, messageId: string) {
  return (
    chatViewport(root)?.querySelector<HTMLElement>(
      `[data-chat-turn="${CSS.escape(messageId)}"]`
    ) ?? null
  )
}

/**
 * Mount a long chat from the newest rows backwards. Opening a chat with
 * hundreds of rows used to render all of them before the first paint; now
 * the last screen paints at once. Older rows mount only when the user
 * scrolls up to them, held in place while rows are added above.
 */
export function useChatHistoryWindow<T>({
  items,
  enabled,
  sessionId,
  scrollRef,
  hasMoreAbove = false,
  onNeedOlder
}: {
  items: T[]
  enabled: boolean
  sessionId: string | null
  scrollRef: RefObject<HTMLDivElement | null>
  /** Older rows exist on the server but are not in `items` yet. */
  hasMoreAbove?: boolean
  onNeedOlder?: () => void
}) {
  const [count, setCount] = useState(() => initialCount(sessionId))
  const sessionRef = useRef(sessionId)
  const leftBottomRef = useRef(false)
  if (sessionRef.current !== sessionId) {
    sessionRef.current = sessionId
    leftBottomRef.current = false
    setCount(initialCount(sessionId))
  }

  const chunkRef = useRef(CHAT_CHUNK)
  const total = items.length
  const countRef = useRef(count)
  countRef.current = count
  const totalRef = useRef(total)
  totalRef.current = total
  const hasMoreAboveRef = useRef(hasMoreAbove)
  hasMoreAboveRef.current = hasMoreAbove
  const onNeedOlderRef = useRef(onNeedOlder)
  onNeedOlderRef.current = onNeedOlder
  const partial = enabled && count < total

  const grow = () => {
    const totalNow = totalRef.current
    if (!enabled || countRef.current >= totalNow) {
      if (hasMoreAboveRef.current) onNeedOlderRef.current?.()
      return false
    }
    // Pin a row that is already mounted and put it back where it was.
    // Measuring and committing in one task means a scroll cannot land
    // in between, and it is a no-op where the browser anchors scroll
    // itself (Chromium) while still correct where it does not (WebKit).
    const viewport = chatViewport(scrollRef.current)
    const anchor = viewport?.querySelector<HTMLElement>('[data-chat-rows] > *')
    const before = anchor?.getBoundingClientRect().top
    const started = performance.now()
    const size = chunkRef.current
    const next = Math.min(totalNow, countRef.current + size)
    flushSync(() => setCount(next))
    countRef.current = next
    chunkRef.current = nextChunkSize(size, performance.now() - started)
    if (viewport && anchor?.isConnected && before != null) {
      const moved = anchor.getBoundingClientRect().top - before
      if (Math.abs(moved) >= 1) viewport.scrollTop += moved
    }
    return true
  }
  const growRef = useRef(grow)
  growRef.current = grow

  useEffect(() => {
    if (!enabled) return
    const viewport = chatViewport(scrollRef.current)
    if (!viewport) return
    let frame = 0
    const pump = () => {
      frame = 0
      if (!leftBottomRef.current) return
      if (viewport.scrollTop > NEAR_TOP_PX) return
      const fromBottom =
        viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight
      if (fromBottom < NEAR_BOTTOM_PX) return
      if (growRef.current()) frame = requestAnimationFrame(pump)
    }
    const onScroll = () => {
      const fromBottom =
        viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight
      if (fromBottom > NEAR_BOTTOM_PX) leftBottomRef.current = true
      if (!leftBottomRef.current || frame) return
      frame = requestAnimationFrame(pump)
    }
    viewport.addEventListener('scroll', onScroll, { passive: true })
    if (leftBottomRef.current && viewport.scrollTop <= NEAR_TOP_PX) {
      frame = requestAnimationFrame(pump)
    }
    return () => {
      cancelAnimationFrame(frame)
      viewport.removeEventListener('scroll', onScroll)
    }
  }, [enabled, scrollRef, sessionId, total])

  const shown = partial ? items.slice(-count) : items
  const hasMore = partial || (enabled && hasMoreAbove)

  const pendingJumpRef = useRef<string | null>(null)
  useEffect(() => {
    const messageId = pendingJumpRef.current
    if (!messageId) return
    const target = turnNode(scrollRef.current, messageId)
    if (!target) return
    pendingJumpRef.current = null
    target.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [scrollRef, shown.length])

  const jumpToTurn = (messageId: string) => {
    const target = turnNode(scrollRef.current, messageId)
    if (target) {
      target.scrollIntoView({ block: 'start', behavior: 'smooth' })
      return
    }
    // Not mounted yet: mount everything, then jump once it exists.
    pendingJumpRef.current = messageId
    setCount(total)
  }

  return { shown, hasMore, jumpToTurn, revealOlder: grow }
}
