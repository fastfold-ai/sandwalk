import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'

import {
  type BrowserPanelRect,
  closeNativeBrowser,
  listenNativeBrowser,
  type NativeBrowserAction,
  nativeBrowserAction,
  type NativeBrowserEvent,
  openNativeBrowser,
  setNativeBrowserBounds,
  setNativeBrowserVisible
} from '@/lib/desktop-browser-panel'
import { perfCount } from '@/lib/perf-probe'

export type NativeWebviewHandle = {
  run: (action: NativeBrowserAction) => void
}

/** How often the placeholder is measured when nothing else reports a change. */
const SYNC_MS = 120
/** Sample points per axis used to find anything drawn above the page. */
const GRID = 6

function rectOf(element: HTMLElement): BrowserPanelRect {
  const box = element.getBoundingClientRect()
  return {
    x: Math.round(box.left),
    y: Math.round(box.top),
    width: Math.round(box.width),
    height: Math.round(box.height)
  }
}

function sameRect(a: BrowserPanelRect | null, b: BrowserPanelRect): boolean {
  return (
    a !== null &&
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height
  )
}

function isOnScreen(element: HTMLElement, rect: BrowserPanelRect): boolean {
  if (rect.width < 8 || rect.height < 8) return false
  if (typeof element.checkVisibility === 'function') {
    return element.checkVisibility({ visibilityProperty: true })
  }
  return element.getClientRects().length > 0
}

/**
 * The native webview always draws above this page, so a menu or dialog that
 * overlaps it would be hidden behind the site. Probe a grid of points: when
 * the topmost element at any of them is not ours, something is on top.
 */
export function isCovered(element: HTMLElement, rect: BrowserPanelRect): boolean {
  if (typeof document.elementFromPoint !== 'function') return false
  for (let row = 0; row < GRID; row += 1) {
    for (let col = 0; col < GRID; col += 1) {
      const x = rect.x + ((col + 0.5) * rect.width) / GRID
      const y = rect.y + ((row + 0.5) * rect.height) / GRID
      const top = document.elementFromPoint(x, y)
      if (top && top !== element && !element.contains(top)) return true
    }
  }
  return false
}

/**
 * A real webview from the desktop shell, kept on top of this placeholder.
 * `request.nonce` changes whenever the address bar asks for a navigation,
 * so opening the same URL twice still reloads it.
 */
export const NativeWebview = forwardRef<
  NativeWebviewHandle,
  {
    id: string
    request: { url: string; nonce: number }
    onEvent: (event: NativeBrowserEvent) => void
    onError: (message: string) => void
  }
>(function NativeWebview({ id, request, onEvent, onError }, ref) {
  const holder = useRef<HTMLDivElement | null>(null)
  const opened = useRef(false)
  const lastRect = useRef<BrowserPanelRect | null>(null)
  const lastShown = useRef(true)
  const onEventRef = useRef(onEvent)
  const onErrorRef = useRef(onError)
  const urlRef = useRef(request.url)
  urlRef.current = request.url
  onEventRef.current = onEvent
  onErrorRef.current = onError
  const [covered, setCovered] = useState(false)

  useImperativeHandle(
    ref,
    () => ({
      run: action => {
        void nativeBrowserAction(id, action).catch(() => undefined)
      }
    }),
    [id]
  )

  useEffect(() => {
    let stop: (() => void) | null = null
    let cancelled = false
    void listenNativeBrowser(event => {
      if (event.id === id) onEventRef.current(event)
    }).then(unlisten => {
      if (cancelled) unlisten()
      else stop = unlisten
    })
    return () => {
      cancelled = true
      stop?.()
      opened.current = false
      void closeNativeBrowser(id).catch(() => undefined)
    }
  }, [id])

  useEffect(() => {
    const element = holder.current
    if (!element) return
    let cancelled = false
    const rect = rectOf(element)
    openNativeBrowser(id, urlRef.current, rect)
      .then(() => {
        if (cancelled) return
        opened.current = true
        lastRect.current = rect
        lastShown.current = true
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        onErrorRef.current(
          cause instanceof Error ? cause.message : 'The page could not be opened.'
        )
      })
    return () => {
      cancelled = true
    }
    // Only a new request navigates. `request.url` also tracks the user's own
    // browsing, which must not load the page a second time.
  }, [id, request.nonce])

  useEffect(() => {
    const element = holder.current
    if (!element) return
    const sync = () => {
      const rect = rectOf(element)
      const onScreen = isOnScreen(element, rect)
      const blocked = onScreen && isCovered(element, rect)
      setCovered(blocked)
      if (!opened.current) return
      const shown = onScreen && !blocked
      if (shown && !sameRect(lastRect.current, rect)) {
        lastRect.current = rect
        perfCount('browser.reposition')
        void setNativeBrowserBounds(id, rect).catch(() => undefined)
      }
      if (shown !== lastShown.current) {
        lastShown.current = shown
        void setNativeBrowserVisible(id, shown).catch(() => undefined)
      }
    }
    sync()
    const timer = window.setInterval(sync, SYNC_MS)
    const resize =
      typeof ResizeObserver === 'function' ? new ResizeObserver(sync) : null
    resize?.observe(element)
    // Menus and dialogs are portalled under <body>; react as they mount.
    const portals =
      typeof MutationObserver === 'function' ? new MutationObserver(sync) : null
    portals?.observe(document.body, { childList: true })
    window.addEventListener('resize', sync)
    return () => {
      window.clearInterval(timer)
      resize?.disconnect()
      portals?.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [id])

  return (
    <div
      ref={holder}
      data-browser-webview={id}
      className="bg-background text-muted-foreground flex min-h-0 flex-1 items-center justify-center text-xs"
    >
      {covered ? 'The page is hidden while something is open over it.' : null}
    </div>
  )
})
