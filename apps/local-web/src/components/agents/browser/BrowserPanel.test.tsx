import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BrowserPanel } from '@/components/agents/browser/BrowserPanel'
import { useBrowserPanel } from '@/lib/browser-panel'
import type { NativeBrowserEvent } from '@/lib/desktop-browser-panel'

const shell = vi.hoisted(() => ({
  native: false,
  backend: 'http://127.0.0.1:8787',
  openExternal: vi.fn(),
  run: vi.fn(),
  emit: null as ((event: NativeBrowserEvent) => void) | null,
  fail: null as ((message: string) => void) | null,
  requests: [] as Array<{ url: string; nonce: number }>
}))

vi.mock('@/lib/desktop', () => ({
  isTauri: () => shell.native,
  openInSystemBrowser: shell.openExternal
}))
vi.mock('@/lib/desktop-browser-panel', () => ({
  nativeBrowserAvailable: () => shell.native
}))
vi.mock('@/lib/backend-url', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/backend-url')>()),
  readStoredBackendUrl: () => shell.backend
}))
vi.mock('@/components/agents/SitePreviewPanel', () => ({
  SitePreviewPanel: ({ siteId, embedded }: { siteId: string; embedded?: boolean }) => (
    <div data-testid="site-preview" data-embedded={String(Boolean(embedded))}>
      {siteId}
    </div>
  )
}))
vi.mock('./NativeWebview', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    NativeWebview: forwardRef(function FakeWebview(
      props: {
        request: { url: string; nonce: number }
        onEvent: (event: NativeBrowserEvent) => void
        onError: (message: string) => void
      },
      ref
    ) {
      useImperativeHandle(ref, () => ({ run: shell.run }))
      shell.emit = props.onEvent
      shell.fail = props.onError
      shell.requests.push(props.request)
      return <div data-testid="native-webview">{props.request.url}</div>
    })
  }
})

const site = (id: string, name: string, updatedAt: string, sessionId = 's1') => ({
  id,
  name,
  slug: name,
  updatedAt,
  sourceSessionId: sessionId
})

function makeClient(overrides: Record<string, unknown> = {}) {
  return {
    previewServers: vi.fn().mockResolvedValue({ servers: [] }),
    listSites: vi.fn().mockResolvedValue([]),
    ...overrides
  } as unknown as LocalAgentClient & Record<string, ReturnType<typeof vi.fn>>
}

const address = () => screen.getByLabelText('Web address') as HTMLInputElement

function go(value: string) {
  fireEvent.change(address(), { target: { value } })
  fireEvent.submit(address().closest('form') as HTMLFormElement)
}

describe('BrowserPanel', () => {
  beforeEach(() => {
    shell.native = false
    shell.backend = 'http://127.0.0.1:8787'
    shell.openExternal.mockReset()
    shell.run.mockReset()
    shell.emit = null
    shell.fail = null
    shell.requests = []
    useBrowserPanel.setState({
      pages: {},
      requests: {},
      tabs: {},
      activeTabId: {}
    })
  })
  afterEach(() => cleanup())

  it('starts empty and says what can be opened', async () => {
    const client = makeClient()
    render(<BrowserPanel client={client} sessionId="s1" />)
    expect(screen.getByText('Open a page')).toBeTruthy()
    expect(screen.getByText(/sites that forbid embedding/)).toBeTruthy()
    await waitFor(() => expect(client.previewServers).toHaveBeenCalledWith('s1', expect.anything()))
    expect((screen.getByLabelText('Reload') as HTMLButtonElement).disabled).toBe(true)
  })

  it('opens a typed address in a frame on the web', () => {
    render(<BrowserPanel client={makeClient()} sessionId="s1" />)
    go('localhost:5173')
    const frame = screen.getByTitle('Web page') as HTMLIFrameElement
    expect(frame.getAttribute('src')).toBe('http://localhost:5173/')
    expect(address().value).toBe('http://localhost:5173/')
    expect((screen.getByLabelText('Back') as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByLabelText('Open in your browser'))
    expect(shell.openExternal).toHaveBeenCalledWith('http://localhost:5173/')
  })

  it('explains what to type when the text is not an address', () => {
    render(<BrowserPanel client={makeClient()} sessionId="s1" />)
    go('hello world')
    expect(screen.getByRole('alert').textContent).toContain('Enter a web address')
    expect(screen.queryByTitle('Web page')).toBeNull()
  })

  it('lists the servers of the chat and opens one', async () => {
    const client = makeClient({
      previewServers: vi.fn().mockResolvedValue({
        servers: [
          { port: 5173, pid: 42, command: 'node', url: 'http://localhost:5173' }
        ]
      })
    })
    render(<BrowserPanel client={client} sessionId="s1" />)
    const chip = await screen.findByTitle('node (pid 42)')
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(chip)
    expect(screen.getByTitle('Web page').getAttribute('src')).toBe(
      'http://localhost:5173'
    )
    expect(chip.getAttribute('aria-pressed')).toBe('true')
  })

  it('stops a listed server', async () => {
    const client = makeClient({
      previewServers: vi.fn().mockResolvedValue({
        servers: [
          { port: 5173, pid: 42, command: 'node', url: 'http://localhost:5173' }
        ]
      }),
      stopPreviewServer: vi.fn().mockResolvedValue({ stopped: true })
    })
    render(<BrowserPanel client={client} sessionId="s1" />)
    fireEvent.click(await screen.findByLabelText('Stop server on port 5173'))
    await waitFor(() =>
      expect(client.stopPreviewServer).toHaveBeenCalledWith('s1', 42)
    )
  })

  it('does not ask a remote machine for its local servers', async () => {
    shell.backend = 'http://10.0.0.5:8787'
    const client = makeClient()
    render(<BrowserPanel client={client} sessionId="s1" />)
    await waitFor(() => expect(client.listSites).toHaveBeenCalled())
    expect(client.previewServers).not.toHaveBeenCalled()
    expect(screen.getByText(/remote machine are not reachable/)).toBeTruthy()
  })

  it('opens on the newest site this chat built, as one page among others', async () => {
    const client = makeClient({
      listSites: vi.fn().mockResolvedValue([
        site('old', 'Old', '2026-01-01'),
        site('new', 'New', '2026-02-01'),
        site('other', 'Other chat', '2026-03-01', 's2')
      ])
    })
    render(<BrowserPanel client={client} sessionId="s1" />)
    const preview = await screen.findByTestId('site-preview')
    expect(preview.textContent).toBe('new')
    expect(preview.dataset.embedded).toBe('true')
    expect(screen.queryByText('Other chat')).toBeNull()
    expect(address().placeholder).toBe('Site: New')

    fireEvent.click(screen.getByTitle('Site built in this chat: Old'))
    expect(screen.getByTestId('site-preview').textContent).toBe('old')

    go('example.com')
    expect(screen.queryByTestId('site-preview')).toBeNull()
    expect(screen.getByTitle('Web page').getAttribute('src')).toBe(
      'https://example.com/'
    )
  })

  it('shows the site that was asked for', async () => {
    const client = makeClient({
      listSites: vi.fn().mockResolvedValue([
        site('a', 'A', '2026-02-01'),
        site('b', 'B', '2026-01-01')
      ])
    })
    render(<BrowserPanel client={client} sessionId="s1" siteId="b" />)
    expect((await screen.findByTestId('site-preview')).textContent).toBe('b')
  })

  it('hides itself on request', () => {
    const onClose = vi.fn()
    render(<BrowserPanel client={makeClient()} sessionId="s1" onClose={onClose} />)
    fireEvent.click(screen.getByLabelText('Hide browser'))
    expect(onClose).toHaveBeenCalled()
  })

  describe('in the desktop app', () => {
    beforeEach(() => {
      shell.native = true
    })

    it('uses the native page and follows where the user goes', () => {
      render(<BrowserPanel client={makeClient()} sessionId="s1" />)
      expect(screen.queryByText(/sites that forbid embedding/)).toBeNull()
      go('github.com')
      expect(screen.getByTestId('native-webview').textContent).toBe(
        'https://github.com/'
      )
      const asked = shell.requests.at(-1)?.nonce

      act(() => shell.emit?.({ id: 's1', kind: 'loading', url: 'https://github.com/login' }))
      expect(address().value).toBe('https://github.com/login')
      act(() => shell.emit?.({ id: 's1', kind: 'loaded', url: 'https://github.com/login' }))
      expect(address().value).toBe('https://github.com/login')
      // The user's own click must not be loaded a second time.
      expect(shell.requests.at(-1)?.nonce).toBe(asked)

      fireEvent.click(screen.getByLabelText('Open in your browser'))
      expect(shell.openExternal).toHaveBeenCalledWith('https://github.com/login')
    })

    it('drives back, forward and reload through the page', () => {
      render(<BrowserPanel client={makeClient()} sessionId="s1" />)
      go('example.com')
      fireEvent.click(screen.getByLabelText('Back'))
      fireEvent.click(screen.getByLabelText('Forward'))
      fireEvent.click(screen.getByLabelText('Reload'))
      expect(shell.run.mock.calls.map(call => call[0])).toEqual([
        'back',
        'forward',
        'reload'
      ])
    })

    it('reports a blocked or failed page', () => {
      render(<BrowserPanel client={makeClient()} sessionId="s1" />)
      go('example.com')
      act(() => shell.emit?.({ id: 's1', kind: 'blocked', url: 'http://127.0.0.1:1420/' }))
      expect(screen.getByRole('alert').textContent).toContain('belongs to Sandwalk')
      act(() => shell.fail?.('Only http and https pages can be opened.'))
      expect(screen.getByRole('alert').textContent).toBe(
        'Only http and https pages can be opened.'
      )
    })

    it('loads a page sent by a link in the chat', () => {
      render(<BrowserPanel client={makeClient()} sessionId="s1" />)
      act(() =>
        useBrowserPanel
          .getState()
          .show('s1', { kind: 'url', url: 'http://localhost:3000/' })
      )
      expect(screen.getByTestId('native-webview').textContent).toBe(
        'http://localhost:3000/'
      )
      expect(address().value).toBe('http://localhost:3000/')
    })
  })
})
