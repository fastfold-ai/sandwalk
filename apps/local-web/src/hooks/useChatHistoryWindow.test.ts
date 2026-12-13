import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import {
  CHAT_CHUNK,
  CHAT_TAIL,
  markChatScrolledUp,
  nextChunkSize,
  useChatHistoryWindow
} from './useChatHistoryWindow'

const items = Array.from({ length: 100 }, (_, index) => `row-${index}`)
const scrollRef = { current: null }

function mount(sessionId: string, enabled = true) {
  return renderHook(
    (props: { sessionId: string; enabled: boolean }) =>
      useChatHistoryWindow({ items, scrollRef, ...props }),
    { initialProps: { sessionId, enabled } }
  )
}

describe('useChatHistoryWindow', () => {
  it('keeps the newest rows until the user asks for older ones', () => {
    const { result } = mount('first-open')
    expect(result.current.shown).toEqual(items.slice(-CHAT_TAIL))
    expect(result.current.hasMore).toBe(true)
    act(() => result.current.revealOlder())
    expect(result.current.shown).toEqual(items.slice(-(CHAT_TAIL + CHAT_CHUNK)))
  })

  it('asks for rows that are not loaded yet', () => {
    const onNeedOlder = vi.fn()
    const { result } = renderHook(() =>
      useChatHistoryWindow({
        items: items.slice(-CHAT_TAIL),
        enabled: true,
        sessionId: 'tail-only',
        scrollRef,
        hasMoreAbove: true,
        onNeedOlder
      })
    )
    act(() => result.current.revealOlder())
    expect(onNeedOlder).toHaveBeenCalledOnce()
    expect(result.current.hasMore).toBe(true)
  })

  it('mounts a short chat whole', () => {
    const { result } = mount('short', false)
    expect(result.current.shown).toBe(items)
  })

  it('mounts whole when the chat was left scrolled up', () => {
    markChatScrolledUp('scrolled-up', true)
    expect(mount('scrolled-up').result.current.shown).toBe(items)
    markChatScrolledUp('scrolled-up', false)
    expect(mount('scrolled-up').result.current.shown).toHaveLength(CHAT_TAIL)
  })

  it('starts over from the newest rows when the chat changes', () => {
    const { result, rerender } = mount('chat-a')
    act(() => result.current.revealOlder())
    expect(result.current.shown.length).toBeGreaterThan(CHAT_TAIL)
    rerender({ sessionId: 'chat-b', enabled: true })
    expect(result.current.shown).toHaveLength(CHAT_TAIL)
  })

  it('mounts everything to jump to a turn that is not on screen yet', () => {
    const { result } = mount('jump')
    act(() => result.current.jumpToTurn('not-mounted'))
    expect(result.current.shown).toBe(items)
  })

  it('grows a chunk that rendered fast and shrinks one that was slow', () => {
    expect(nextChunkSize(CHAT_CHUNK, 2)).toBe(CHAT_CHUNK * 2)
    expect(nextChunkSize(CHAT_CHUNK, 20)).toBe(CHAT_CHUNK)
    expect(nextChunkSize(CHAT_CHUNK, 60)).toBe(CHAT_CHUNK / 2)
    expect(nextChunkSize(160, 1)).toBe(160)
    expect(nextChunkSize(10, 500)).toBe(10)
  })
})
