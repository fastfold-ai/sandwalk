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

export type BrowserTab = {
  id: string
  page: BrowserPage
  title: string
}

type BrowserPanelState = {
  pages: Record<string, BrowserPage>
  requests: Record<string, BrowserRequest>
  tabs: Record<string, BrowserTab[]>
  activeTabId: Record<string, string>
  /** Show a page. A URL is loaded again even when it is already showing. */
  show: (sessionId: string, page: BrowserPage) => void
  /** Record where the user went inside the page, without loading anything. */
  follow: (sessionId: string, url: string) => void
  /** Load the current address again. */
  reload: (sessionId: string) => void
  openTab: (sessionId: string, page?: BrowserPage) => void
  closeTab: (sessionId: string, tabId: string) => void
  selectTab: (sessionId: string, tabId: string) => void
  renameTab: (sessionId: string, title: string) => void
}

let tabSeq = 0
function nextTabId(): string {
  tabSeq += 1
  return `tab_${tabSeq}`
}

function titleFor(page: BrowserPage): string {
  if (page.kind === 'url') return browserUrlLabel(page.url)
  if (page.kind === 'site') return 'Site'
  return 'New tab'
}

function syncActive(
  sessionId: string,
  tabs: BrowserTab[],
  activeId: string,
  requests: Record<string, BrowserRequest>,
  reloadUrl: boolean
): Pick<BrowserPanelState, 'pages' | 'requests' | 'tabs' | 'activeTabId'> {
  const active = tabs.find(tab => tab.id === activeId) ?? tabs[0]
  const page = active?.page ?? START
  const nextRequests = { ...requests }
  if (page.kind === 'url' && reloadUrl) {
    const nonce = (requests[sessionId]?.nonce ?? 0) + 1
    nextRequests[sessionId] = { url: page.url, nonce }
  } else if (page.kind === 'url') {
    const current = requests[sessionId]
    nextRequests[sessionId] = {
      url: page.url,
      nonce: current?.nonce ?? 1
    }
  }
  return {
    pages: { [sessionId]: page },
    requests: nextRequests,
    tabs: { [sessionId]: tabs },
    activeTabId: { [sessionId]: active?.id ?? '' }
  }
}

/** Kept in memory only: a reload starts every chat on the start page. */
export const useBrowserPanel = create<BrowserPanelState>(set => ({
  pages: {},
  requests: {},
  tabs: {},
  activeTabId: {},
  show: (sessionId, page) =>
    set(state => {
      const existing = state.tabs[sessionId] ?? []
      const activeId = state.activeTabId[sessionId] || existing[0]?.id || nextTabId()
      const tabs =
        existing.length === 0
          ? [{ id: activeId, page, title: titleFor(page) }]
          : existing.map(tab =>
              tab.id === activeId
                ? { ...tab, page, title: titleFor(page) }
                : tab
            )
      const synced = syncActive(
        sessionId,
        tabs,
        activeId,
        state.requests,
        page.kind === 'url'
      )
      return {
        pages: { ...state.pages, ...synced.pages },
        requests: synced.requests,
        tabs: { ...state.tabs, ...synced.tabs },
        activeTabId: { ...state.activeTabId, ...synced.activeTabId }
      }
    }),
  follow: (sessionId, url) =>
    set(state => {
      const request = state.requests[sessionId]
      if (!request || state.pages[sessionId]?.kind !== 'url') return state
      const tabs = (state.tabs[sessionId] ?? []).map(tab =>
        tab.id === state.activeTabId[sessionId]
          ? { ...tab, page: { kind: 'url' as const, url }, title: browserUrlLabel(url) }
          : tab
      )
      return {
        pages: { ...state.pages, [sessionId]: { kind: 'url', url } },
        requests: { ...state.requests, [sessionId]: { ...request, url } },
        tabs: { ...state.tabs, [sessionId]: tabs }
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
    }),
  openTab: (sessionId, page = START) =>
    set(state => {
      const id = nextTabId()
      const tabs = [
        ...(state.tabs[sessionId] ?? [
          {
            id: state.activeTabId[sessionId] || nextTabId(),
            page: state.pages[sessionId] ?? START,
            title: titleFor(state.pages[sessionId] ?? START)
          }
        ]),
        { id, page, title: titleFor(page) }
      ]
      const synced = syncActive(sessionId, tabs, id, state.requests, page.kind === 'url')
      return {
        pages: { ...state.pages, ...synced.pages },
        requests: synced.requests,
        tabs: { ...state.tabs, ...synced.tabs },
        activeTabId: { ...state.activeTabId, ...synced.activeTabId }
      }
    }),
  closeTab: (sessionId, tabId) =>
    set(state => {
      const current = state.tabs[sessionId] ?? []
      const tabs = current.filter(tab => tab.id !== tabId)
      if (tabs.length === 0) {
        const id = nextTabId()
        const fresh = [{ id, page: START, title: 'New tab' }]
        return {
          pages: { ...state.pages, [sessionId]: START },
          tabs: { ...state.tabs, [sessionId]: fresh },
          activeTabId: { ...state.activeTabId, [sessionId]: id }
        }
      }
      const activeId =
        state.activeTabId[sessionId] === tabId
          ? tabs[tabs.length - 1].id
          : state.activeTabId[sessionId]
      const synced = syncActive(sessionId, tabs, activeId, state.requests, false)
      return {
        pages: { ...state.pages, ...synced.pages },
        requests: synced.requests,
        tabs: { ...state.tabs, ...synced.tabs },
        activeTabId: { ...state.activeTabId, ...synced.activeTabId }
      }
    }),
  selectTab: (sessionId, tabId) =>
    set(state => {
      const tabs = state.tabs[sessionId] ?? []
      if (!tabs.some(tab => tab.id === tabId)) return state
      const synced = syncActive(sessionId, tabs, tabId, state.requests, true)
      return {
        pages: { ...state.pages, ...synced.pages },
        requests: synced.requests,
        activeTabId: { ...state.activeTabId, ...synced.activeTabId }
      }
    }),
  renameTab: (sessionId, title) =>
    set(state => {
      const tabs = (state.tabs[sessionId] ?? []).map(tab =>
        tab.id === state.activeTabId[sessionId] ? { ...tab, title } : tab
      )
      return { tabs: { ...state.tabs, [sessionId]: tabs } }
    })
}))

const NO_TABS: BrowserTab[] = []

export function browserTabsFor(
  tabs: Record<string, BrowserTab[]>,
  sessionId: string
): BrowserTab[] {
  return tabs[sessionId] ?? NO_TABS
}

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
export const ADD_BROWSER_TO_CHAT_EVENT = 'sandwalk:add-browser-to-chat'

export function requestAddBrowserToChat(text: string) {
  window.dispatchEvent(
    new CustomEvent<{ text: string }>(ADD_BROWSER_TO_CHAT_EVENT, {
      detail: { text }
    })
  )
}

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
