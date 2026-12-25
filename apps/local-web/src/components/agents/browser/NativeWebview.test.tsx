import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  isCovered,
  NativeWebview,
  type NativeWebviewHandle
} from '@/components/agents/browser/NativeWebview'
import type { NativeBrowserEvent } from '@/lib/desktop-browser-panel'

const bridge = vi.hoisted(() => ({
  open: vi.fn(),
  bounds: vi.fn(),
  visible: vi.fn(),
  action: vi.fn(),
  close: vi.fn(),
  unlisten: vi.fn(),
  handler: null as ((event: NativeBrowserEvent) => void) | null
}))

vi.mock('@/lib/desktop-browser-panel', () => ({
  openNativeBrowser: bridge.open,
  setNativeBrowserBounds: bridge.bounds,
  setNativeBrowserVisible: bridge.visible,
  nativeBrowserAction: bridge.action,
  closeNativeBrowser: bridge.close,
  listenNativeBrowser: async (handler: (event: NativeBrowserEvent) => void) => {
    bridge.handler = handler
    return bridge.unlisten
  }
}))

let box = { left: 100, top: 50, width: 400, height: 300 }
let topElement: Element | null = null

function placeholder() {
  return document.querySelector('[data-browser-webview]') as HTMLElement
}

describe('NativeWebview', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    for (const mock of [bridge.open, bridge.bounds, bridge.visible, bridge.action, bridge.close]) {
      mock.mockReset().mockResolvedValue(undefined)
    }
    bridge.unlisten.mockReset()
    bridge.handler = null
    box = { left: 100, top: 50, width: 400, height: 300 }
    topElement = null
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ ...box, right: 0, bottom: 0, x: box.left, y: box.top, toJSON: () => ({}) })
    )
    document.elementFromPoint = () => topElement ?? placeholder()
    // jsdom lays nothing out, so say the placeholder is displayed.
    HTMLElement.prototype.checkVisibility = () => true
  })
  afterEach(() => {
    cleanup()
    delete (HTMLElement.prototype as { checkVisibility?: unknown }).checkVisibility
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const mount = (request = { url: 'https://example.com/', nonce: 1 }) => {
    const onEvent = vi.fn()
    const onError = vi.fn()
    const ref = createRef<NativeWebviewHandle>()
    const view = render(
      <NativeWebview ref={ref} id="s1" request={request} onEvent={onEvent} onError={onError} />
    )
    const update = (next: { url: string; nonce: number }) =>
      view.rerender(
        <NativeWebview ref={ref} id="s1" request={next} onEvent={onEvent} onError={onError} />
      )
    return { onEvent, onError, ref, update, unmount: view.unmount }
  }

  it('opens the page over its placeholder and closes it when removed', async () => {
    const { unmount } = mount()
    await waitFor(() =>
      expect(bridge.open).toHaveBeenCalledWith('s1', 'https://example.com/', {
        x: 100,
        y: 50,
        width: 400,
        height: 300
      })
    )
    unmount()
    expect(bridge.close).toHaveBeenCalledWith('s1')
  })

  it('navigates on a new request, not when the address only follows the user', async () => {
    const { update } = mount()
    await waitFor(() => expect(bridge.open).toHaveBeenCalledTimes(1))
    update({ url: 'https://example.com/docs', nonce: 1 })
    expect(bridge.open).toHaveBeenCalledTimes(1)
    update({ url: 'https://example.com/docs', nonce: 2 })
    await waitFor(() => expect(bridge.open).toHaveBeenCalledTimes(2))
    expect(bridge.open.mock.calls[1][1]).toBe('https://example.com/docs')
  })

  it('moves the page when its placeholder moves', async () => {
    mount()
    await waitFor(() => expect(bridge.open).toHaveBeenCalled())
    await act(async () => {
      await Promise.resolve()
    })
    box = { left: 300, top: 50, width: 200, height: 300 }
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(bridge.bounds).toHaveBeenLastCalledWith('s1', {
      x: 300,
      y: 50,
      width: 200,
      height: 300
    })
  })

  it('hides the page while something is drawn over it, then brings it back', async () => {
    mount()
    await waitFor(() => expect(bridge.open).toHaveBeenCalled())
    await act(async () => {
      await Promise.resolve()
    })
    topElement = document.body
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(bridge.visible).toHaveBeenLastCalledWith('s1', false)
    expect(screen.getByText(/hidden while something is open/)).toBeTruthy()

    topElement = null
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(bridge.visible).toHaveBeenLastCalledWith('s1', true)
    expect(screen.queryByText(/hidden while something is open/)).toBeNull()
  })

  it('hides the page when its placeholder has no size', async () => {
    mount()
    await waitFor(() => expect(bridge.open).toHaveBeenCalled())
    await act(async () => {
      await Promise.resolve()
    })
    box = { left: 0, top: 0, width: 0, height: 0 }
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(bridge.visible).toHaveBeenLastCalledWith('s1', false)
  })

  it('passes on events for its own page only, and actions to the shell', async () => {
    const { onEvent, ref } = mount()
    await waitFor(() => expect(bridge.handler).not.toBeNull())
    bridge.handler?.({ id: 'other', kind: 'loaded' })
    bridge.handler?.({ id: 's1', kind: 'title', title: 'Example' })
    expect(onEvent).toHaveBeenCalledTimes(1)
    expect(onEvent).toHaveBeenCalledWith({ id: 's1', kind: 'title', title: 'Example' })

    ref.current?.run('back')
    expect(bridge.action).toHaveBeenCalledWith('s1', 'back')
  })

  it('reports a page the shell refused to open', async () => {
    bridge.open.mockRejectedValueOnce(new Error('Only http and https pages can be opened.'))
    const { onError } = mount()
    await waitFor(() =>
      expect(onError).toHaveBeenCalledWith('Only http and https pages can be opened.')
    )
  })
})

describe('isCovered', () => {
  afterEach(() => vi.restoreAllMocks())

  it('is true when another element is topmost anywhere over the page', () => {
    const page = document.createElement('div')
    const child = document.createElement('span')
    page.append(child)
    const menu = document.createElement('div')
    const rect = { x: 0, y: 0, width: 600, height: 600 }

    document.elementFromPoint = () => child
    expect(isCovered(page, rect)).toBe(false)

    document.elementFromPoint = (x: number, y: number) =>
      x > 500 && y > 500 ? menu : page
    expect(isCovered(page, rect)).toBe(true)

    document.elementFromPoint = () => null
    expect(isCovered(page, rect)).toBe(false)
  })
})
