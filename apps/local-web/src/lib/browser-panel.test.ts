import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  browserPageFor,
  browserRequestFor,
  browserTabsFor,
  browserUrlLabel,
  isLoopbackUrl,
  normalizeBrowserUrl,
  OPEN_IN_BROWSER_PANEL_EVENT,
  requestAddBrowserToChat,
  requestOpenInBrowserPanel,
  useBrowserPanel
} from '@/lib/browser-panel'

describe('normalizeBrowserUrl', () => {
  it('keeps a full address', () => {
    expect(normalizeBrowserUrl('https://example.com/a?b=1')).toBe(
      'https://example.com/a?b=1'
    )
  })

  it('uses http for hosts on this computer', () => {
    expect(normalizeBrowserUrl('localhost:5173')).toBe('http://localhost:5173/')
    expect(normalizeBrowserUrl('127.0.0.1:3000/docs')).toBe(
      'http://127.0.0.1:3000/docs'
    )
    expect(normalizeBrowserUrl('localhost')).toBe('http://localhost/')
  })

  it('reads a bare port as a local server', () => {
    expect(normalizeBrowserUrl('5173')).toBe('http://localhost:5173/')
    expect(normalizeBrowserUrl(':8080')).toBe('http://localhost:8080/')
  })

  it('uses https for a domain', () => {
    expect(normalizeBrowserUrl('  github.com/pingdotgg/t3code ')).toBe(
      'https://github.com/pingdotgg/t3code'
    )
  })

  it('refuses text that is not an address', () => {
    expect(normalizeBrowserUrl('')).toBeNull()
    expect(normalizeBrowserUrl('hello world')).toBeNull()
    expect(normalizeBrowserUrl('hello')).toBeNull()
  })

  it('refuses schemes other than http and https', () => {
    expect(normalizeBrowserUrl('file:///etc/passwd')).toBeNull()
    expect(normalizeBrowserUrl('tauri://localhost')).toBeNull()
    expect(normalizeBrowserUrl('http://')).toBeNull()
  })
})

describe('isLoopbackUrl', () => {
  it('is true only for pages served from this computer', () => {
    expect(isLoopbackUrl('http://localhost:5173/')).toBe(true)
    expect(isLoopbackUrl('http://127.0.0.1:8000/x')).toBe(true)
    expect(isLoopbackUrl('https://example.com')).toBe(false)
    expect(isLoopbackUrl('file:///localhost')).toBe(false)
    expect(isLoopbackUrl('not a url')).toBe(false)
  })
})

describe('browserUrlLabel', () => {
  it('shortens an address to host and port', () => {
    expect(browserUrlLabel('http://127.0.0.1:5173/app')).toBe('localhost:5173')
    expect(browserUrlLabel('https://www.example.com/docs')).toBe('example.com')
    expect(browserUrlLabel('nonsense')).toBe('nonsense')
  })
})

describe('useBrowserPanel', () => {
  beforeEach(() => {
    useBrowserPanel.setState({
      pages: {},
      requests: {},
      tabs: {},
      activeTabId: {}
    })
  })

  const state = () => useBrowserPanel.getState()

  it('starts every chat on the start page with nothing requested', () => {
    expect(browserPageFor(state().pages, 's1')).toEqual({ kind: 'start' })
    expect(browserRequestFor(state().requests, 's1')).toEqual({
      url: '',
      nonce: 0
    })
  })

  it('requests a URL again each time it is shown', () => {
    state().show('s1', { kind: 'url', url: 'http://localhost:5173/' })
    state().show('s1', { kind: 'url', url: 'http://localhost:5173/' })
    expect(browserRequestFor(state().requests, 's1')).toEqual({
      url: 'http://localhost:5173/',
      nonce: 2
    })
    expect(browserPageFor(state().pages, 's2')).toEqual({ kind: 'start' })
  })

  it('shows a site without touching the last requested address', () => {
    state().show('s1', { kind: 'url', url: 'https://example.com/' })
    state().show('s1', { kind: 'site', siteId: 'site-1' })
    expect(browserPageFor(state().pages, 's1')).toEqual({
      kind: 'site',
      siteId: 'site-1'
    })
    expect(browserRequestFor(state().requests, 's1').nonce).toBe(1)
  })

  it('follows the user inside a page without a new request', () => {
    state().show('s1', { kind: 'url', url: 'https://example.com/' })
    state().follow('s1', 'https://example.com/docs')
    expect(browserPageFor(state().pages, 's1')).toEqual({
      kind: 'url',
      url: 'https://example.com/docs'
    })
    expect(browserRequestFor(state().requests, 's1')).toEqual({
      url: 'https://example.com/docs',
      nonce: 1
    })
  })

  it('keeps more than one tab and switches between them', () => {
    state().show('s1', { kind: 'url', url: 'https://example.com/' })
    state().openTab('s1', { kind: 'url', url: 'http://localhost:5173/' })
    expect(browserTabsFor(state().tabs, 's1')).toHaveLength(2)
    expect(browserPageFor(state().pages, 's1')).toEqual({
      kind: 'url',
      url: 'http://localhost:5173/'
    })
    const first = browserTabsFor(state().tabs, 's1')[0]
    state().selectTab('s1', first.id)
    expect(browserPageFor(state().pages, 's1')).toEqual({
      kind: 'url',
      url: 'https://example.com/'
    })
    state().renameTab('s1', 'Docs')
    expect(browserTabsFor(state().tabs, 's1')[0].title).toBe('Docs')
    state().closeTab('s1', first.id)
    expect(browserTabsFor(state().tabs, 's1')).toHaveLength(1)
    state().closeTab('s1', browserTabsFor(state().tabs, 's1')[0].id)
    expect(browserPageFor(state().pages, 's1')).toEqual({ kind: 'start' })
  })

  it('ignores a late page event once a site is showing', () => {
    state().show('s1', { kind: 'url', url: 'https://example.com/' })
    state().show('s1', { kind: 'site', siteId: 'site-1' })
    state().follow('s1', 'https://example.com/late')
    expect(browserPageFor(state().pages, 's1').kind).toBe('site')
    state().follow('unknown', 'https://example.com/')
    expect(state().pages.unknown).toBeUndefined()
  })

  it('reloads only a chat that has requested a page', () => {
    state().reload('s1')
    expect(state().requests.s1).toBeUndefined()
    state().show('s1', { kind: 'url', url: 'https://example.com/' })
    state().reload('s1')
    expect(browserRequestFor(state().requests, 's1').nonce).toBe(2)
  })
})

describe('requestAddBrowserToChat', () => {
  it('sends the selected page text to the chat', () => {
    const seen: string[] = []
    const onAdd = (event: Event) => {
      seen.push((event as CustomEvent<{ text: string }>).detail.text)
    }
    window.addEventListener('sandwalk:add-browser-to-chat', onAdd)
    requestAddBrowserToChat('button Save')
    window.removeEventListener('sandwalk:add-browser-to-chat', onAdd)
    expect(seen).toEqual(['button Save'])
  })
})

describe('requestOpenInBrowserPanel', () => {
  it('reports whether a panel took the URL', () => {
    const parent = document.createElement('div')
    const link = document.createElement('a')
    parent.append(link)
    expect(requestOpenInBrowserPanel(link, 'http://localhost:1/')).toBe(false)

    const taken = vi.fn((event: Event) => event.preventDefault())
    parent.addEventListener(OPEN_IN_BROWSER_PANEL_EVENT, taken)
    expect(requestOpenInBrowserPanel(link, 'http://localhost:1/')).toBe(true)
    expect((taken.mock.calls[0][0] as CustomEvent).detail).toEqual({
      url: 'http://localhost:1/'
    })
  })
})
