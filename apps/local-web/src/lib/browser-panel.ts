import { create } from 'zustand'

/** What the browser panel of one chat is showing. */
export type BrowserPage =
  | { kind: 'start' }
  | { kind: 'url'; url: string }
  | { kind: 'site'; siteId: string }

const START: BrowserPage = { kind: 'start' }

/** The last address a chat's page area was asked to load. */
export type BrowserRequest = { url: string; nonce: number }

const NO_REQUEST: BrowserRequest = { url: '', nonce: 0 }

type BrowserPanelState = {
  pages: Record<string, BrowserPage>
  requests: Record<string, BrowserRequest>
  /** Show a page. A URL is loaded again even when it is already showing. */
  show: (sessionId: string, page: BrowserPage) => void
  /** Record where the user went inside the page, without loading anything. */
  follow: (sessionId: string, url: string) => void
  /** Load the current address again. */
  reload: (sessionId: string) => void
}

/** Kept in memory only: a reload starts every chat on the start page. */
export const useBrowserPanel = create<BrowserPanelState>(set => ({
  pages: {},
  requests: {},
  show: (sessionId, page) =>
    set(state => {
      const pages = { ...state.pages, [sessionId]: page }
      if (page.kind !== 'url') return { pages }
      const nonce = (state.requests[sessionId]?.nonce ?? 0) + 1
      return {
        pages,
        requests: { ...state.requests, [sessionId]: { url: page.url, nonce } }
      }
    }),
  follow: (sessionId, url) =>
    set(state => {
      const request = state.requests[sessionId]
      if (!request || state.pages[sessionId]?.kind !== 'url') return state
      return {
        pages: { ...state.pages, [sessionId]: { kind: 'url', url } },
        requests: { ...state.requests, [sessionId]: { ...request, url } }
      }
    }),
  reload: sessionId =>
    set(state => {
      const request = state.requests[sessionId]
      if (!request) return state
      return {
        requests: {
          ...state.requests,
          [sessionId]: { ...request, nonce: request.nonce + 1 }
        }
      }
    })
}))

export function browserPageFor(
  pages: Record<string, BrowserPage>,
  sessionId: string
): BrowserPage {
  return pages[sessionId] ?? START
}

export function browserRequestFor(
  requests: Record<string, BrowserRequest>,
  sessionId: string
): BrowserRequest {
  return requests[sessionId] ?? NO_REQUEST
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0'])

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i
const HOST_WITH_PORT = /^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:]+\])(:\d+)?(\/|$)/i

/**
 * Turn what was typed in the address bar into a URL, or null when it is not
 * an address. Local hosts default to http, everything else to https.
 */
export function normalizeBrowserUrl(input: string): string | null {
  const raw = input.trim()
  if (!raw || /\s/.test(raw)) return null
  let candidate = raw
  if (!HAS_SCHEME.test(raw)) {
    if (/^:?\d{2,5}$/.test(raw)) {
      candidate = `http://localhost:${raw.replace(':', '')}`
    } else if (HOST_WITH_PORT.test(raw)) {
      candidate = `http://${raw}`
    } else if (raw.includes('.')) {
      candidate = `https://${raw}`
    } else {
      return null
    }
  }
  try {
    const url = new URL(candidate)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (!url.hostname) return null
    return url.toString()
  } catch {
    return null
  }
}

/** True for a page served from this computer, such as a dev server. */
export function isLoopbackUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      LOOPBACK_HOSTS.has(url.hostname)
    )
  } catch {
    return false
  }
}

/** Short text for a tab or chip: `localhost:5173`, `example.com`. */
export function browserUrlLabel(value: string): string {
  try {
    const url = new URL(value)
    const host = url.hostname === '127.0.0.1' ? 'localhost' : url.hostname
    return url.port ? `${host}:${url.port}` : host.replace(/^www\./, '')
  } catch {
    return value
  }
}

/**
 * A link asks the chat it sits in to show a URL in its browser panel. The
 * event bubbles from the link, so only that chat's panel answers; it calls
 * `preventDefault()` when it takes the URL.
 */
export const OPEN_IN_BROWSER_PANEL_EVENT = 'sandwalk:open-in-browser-panel'

export type OpenInBrowserPanelDetail = { url: string }

/** Returns true when a browser panel took the URL. */
export function requestOpenInBrowserPanel(
  origin: EventTarget,
  url: string
): boolean {
  const event = new CustomEvent<OpenInBrowserPanelDetail>(
    OPEN_IN_BROWSER_PANEL_EVENT,
    { bubbles: true, cancelable: true, detail: { url } }
  )
  return !origin.dispatchEvent(event)
}
