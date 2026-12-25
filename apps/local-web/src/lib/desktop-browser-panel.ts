/**
 * Bridge to the native browser panel (`src-tauri/src/browser_panel.rs`): a
 * real webview the desktop shell places over a rectangle of this page.
 */
import { isTauri } from '@/lib/desktop'

export type BrowserPanelRect = {
  x: number
  y: number
  width: number
  height: number
}

export type NativeBrowserEvent = {
  id: string
  kind: 'loading' | 'loaded' | 'title' | 'blocked'
  url?: string
  title?: string
}

export type NativeBrowserAction = 'back' | 'forward' | 'reload' | 'pick'

type TauriBridge = {
  core?: {
    invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>
  }
  event?: {
    listen: (
      event: string,
      handler: (event: { payload: unknown }) => void
    ) => Promise<() => void>
  }
}

const EVENT = 'sandwalk://browser-panel'

const bridge = (): TauriBridge | null =>
  (globalThis as { __TAURI__?: TauriBridge }).__TAURI__ ?? null

/** The native panel exists only in the desktop app. */
export function nativeBrowserAvailable(): boolean {
  return isTauri() && Boolean(bridge()?.core?.invoke)
}

async function call(cmd: string, args: Record<string, unknown>): Promise<void> {
  const invoke = bridge()?.core?.invoke
  if (!invoke) throw new Error('The browser needs the Sandwalk desktop app.')
  try {
    await invoke(cmd, args)
  } catch (cause) {
    throw new Error(typeof cause === 'string' ? cause : 'The page could not be opened.')
  }
}

/** Open `url` in the panel `id`, creating the webview on first use. */
export function openNativeBrowser(
  id: string,
  url: string,
  rect: BrowserPanelRect
): Promise<void> {
  return call('browser_panel_open', { id, url, ...rect })
}

export function setNativeBrowserBounds(
  id: string,
  rect: BrowserPanelRect
): Promise<void> {
  return call('browser_panel_set_bounds', { id, ...rect })
}

export function setNativeBrowserVisible(
  id: string,
  visible: boolean
): Promise<void> {
  return call('browser_panel_set_visible', { id, visible })
}

export function nativeBrowserAction(
  id: string,
  action: NativeBrowserAction
): Promise<void> {
  return call('browser_panel_action', { id, action })
}

export function closeNativeBrowser(id: string): Promise<void> {
  return call('browser_panel_close', { id })
}

/** Page events (loading, loaded, title, blocked) for every panel of this window. */
export async function listenNativeBrowser(
  handler: (event: NativeBrowserEvent) => void
): Promise<() => void> {
  const listen = bridge()?.event?.listen
  if (!listen) return () => {}
  return listen(EVENT, event => {
    const payload = event.payload as NativeBrowserEvent | null
    if (payload?.id && payload.kind) handler(payload)
  })
}
