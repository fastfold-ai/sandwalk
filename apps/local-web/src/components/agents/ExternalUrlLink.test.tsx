import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ExternalUrlLink } from '@/components/agents/ExternalUrlLink'
import { OPEN_IN_BROWSER_PANEL_EVENT } from '@/lib/browser-panel'

const desktop = vi.hoisted(() => ({ openExternal: vi.fn() }))

vi.mock('@/lib/desktop', () => ({ openInSystemBrowser: desktop.openExternal }))
vi.mock('@/lib/favicon', () => ({ faviconCandidatesForUrl: () => [] }))

function Chat({ taken, href }: { taken?: (url: string) => void; href: string }) {
  return (
    <div
      ref={node => {
        if (!node || !taken) return
        node.addEventListener(OPEN_IN_BROWSER_PANEL_EVENT, event => {
          event.preventDefault()
          taken((event as CustomEvent<{ url: string }>).detail.url)
        })
      }}
    >
      <ExternalUrlLink href={href}>open</ExternalUrlLink>
    </div>
  )
}

describe('ExternalUrlLink', () => {
  beforeEach(() => desktop.openExternal.mockReset())
  afterEach(() => cleanup())

  it('opens a public link in the system browser', () => {
    const taken = vi.fn()
    render(<Chat taken={taken} href="https://example.com/" />)
    fireEvent.click(screen.getByText('open'))
    expect(taken).not.toHaveBeenCalled()
    expect(desktop.openExternal).toHaveBeenCalledWith('https://example.com/')
  })

  it("hands a local server link to the chat's browser panel", () => {
    const taken = vi.fn()
    render(<Chat taken={taken} href="http://localhost:5173/" />)
    fireEvent.click(screen.getByText('open'))
    expect(taken).toHaveBeenCalledWith('http://localhost:5173/')
    expect(desktop.openExternal).not.toHaveBeenCalled()
  })

  it('falls back to the system browser when no panel takes the link', () => {
    render(<Chat href="http://localhost:5173/" />)
    fireEvent.click(screen.getByText('open'))
    expect(desktop.openExternal).toHaveBeenCalledWith('http://localhost:5173/')
  })

  it('uses the system browser on Cmd-click', () => {
    const taken = vi.fn()
    render(<Chat taken={taken} href="http://localhost:5173/" />)
    fireEvent.click(screen.getByText('open'), { metaKey: true })
    expect(taken).not.toHaveBeenCalled()
    expect(desktop.openExternal).toHaveBeenCalledWith('http://localhost:5173/')
  })
})
