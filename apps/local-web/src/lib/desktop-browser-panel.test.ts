import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  closeNativeBrowser,
  listenNativeBrowser,
  nativeBrowserAction,
  nativeBrowserAvailable,
  openNativeBrowser,
  setNativeBrowserBounds,
  setNativeBrowserVisible
} from '@/lib/desktop-browser-panel'

type Handler = (event: { payload: unknown }) => void

const rect = { x: 10, y: 20, width: 300, height: 400 }

function installBridge() {
  const invoke = vi.fn().mockResolvedValue(undefined)
  const handlers: Handler[] = []
  const unlisten = vi.fn()
  const listen = vi.fn(async (_event: string, handler: Handler) => {
    handlers.push(handler)
    return unlisten
  })
  ;(globalThis as Record<string, unknown>).__TAURI__ = {
    core: { invoke },
    event: { listen }
  }
  return { invoke, listen, handlers, unlisten }
}

describe('desktop browser panel bridge', () => {
  beforeEach(() => {
    delete (globalThis as Record<string, unknown>).__TAURI__
  })
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__TAURI__
  })

  it('is unavailable outside the desktop app', async () => {
    expect(nativeBrowserAvailable()).toBe(false)
    await expect(openNativeBrowser('s1', 'https://example.com', rect)).rejects.toThrow(
      'desktop app'
    )
    const stop = await listenNativeBrowser(vi.fn())
    expect(stop()).toBeUndefined()
  })

  it('sends each command with the panel id', async () => {
    const { invoke } = installBridge()
    expect(nativeBrowserAvailable()).toBe(true)

    await openNativeBrowser('s1', 'https://example.com', rect)
    await setNativeBrowserBounds('s1', rect)
    await setNativeBrowserVisible('s1', false)
    await nativeBrowserAction('s1', 'reload')
    await closeNativeBrowser('s1')

    expect(invoke.mock.calls).toEqual([
      ['browser_panel_open', { id: 's1', url: 'https://example.com', ...rect }],
      ['browser_panel_set_bounds', { id: 's1', ...rect }],
      ['browser_panel_set_visible', { id: 's1', visible: false }],
      ['browser_panel_action', { id: 's1', action: 'reload' }],
      ['browser_panel_close', { id: 's1' }]
    ])
  })

  it('passes on the reason the shell gives for a refusal', async () => {
    const { invoke } = installBridge()
    invoke.mockRejectedValueOnce('Only http and https pages can be opened.')
    await expect(openNativeBrowser('s1', 'file:///x', rect)).rejects.toThrow(
      'Only http and https pages can be opened.'
    )
    invoke.mockRejectedValueOnce({ code: 1 })
    await expect(closeNativeBrowser('s1')).rejects.toThrow(
      'The page could not be opened.'
    )
  })

  it('delivers well-formed page events and stops on request', async () => {
    const { handlers, listen, unlisten } = installBridge()
    const seen = vi.fn()
    const stop = await listenNativeBrowser(seen)
    expect(listen).toHaveBeenCalledWith('sandwalk://browser-panel', expect.any(Function))

    handlers[0]({ payload: { id: 's1', kind: 'loaded', url: 'https://example.com/' } })
    handlers[0]({ payload: null })
    handlers[0]({ payload: { kind: 'loaded' } })
    expect(seen).toHaveBeenCalledTimes(1)
    expect(seen).toHaveBeenCalledWith({
      id: 's1',
      kind: 'loaded',
      url: 'https://example.com/'
    })

    stop()
    expect(unlisten).toHaveBeenCalled()
  })
})
