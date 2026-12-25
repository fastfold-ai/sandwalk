import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentSession } from '@sandwalk/agent-ui-core'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ThreadFooter } from '@/components/agents/coding/ThreadFooter'
import { OPEN_REMOTE_EVENT, type OpenRemoteDetail } from '@/lib/open-remote'

vi.mock('@/lib/desktop', () => ({
  isTauri: () => true,
  platformOS: () => 'macos'
}))
vi.mock('@/lib/backend-url', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/backend-url')>()),
  readStoredBackendUrl: () => 'http://127.0.0.1:8787'
}))

afterEach(() => {
  cleanup()
})

const baseSession = {
  id: 'chat_1',
  title: 'Chat',
  status: 'idle',
  organizeLabel: null,
  projectId: null,
  specialistId: null,
  workspacePath: '/Users/dev/app',
  sandboxBackend: 'builtin',
  lastMessageAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z'
} as AgentSession

function makeClient(): LocalAgentClient {
  return {
    gitStatus: vi.fn().mockResolvedValue({
      branch: 'feat/parser',
      dirty: true,
      ahead: 0,
      behind: 0,
      files: [{ path: 'a.ts', status: 'M' }]
    }),
    getSandboxSettings: vi.fn().mockResolvedValue({ modalConfigured: true }),
    listSshHosts: vi
      .fn()
      .mockResolvedValue([
        { id: 'h1', alias: 'gpu-box', host: '10.0.0.5', user: 'dev' }
      ])
  } as unknown as LocalAgentClient
}

function mount(
  session: AgentSession = baseSession,
  props: Partial<Parameters<typeof ThreadFooter>[0]> = {}
) {
  const onSelectSandbox = vi.fn()
  render(
    <MemoryRouter>
      <ThreadFooter
        client={makeClient()}
        session={session}
        provider="openrouter"
        sandboxStatus={null}
        sandboxBusy={false}
        onOpenDiff={() => undefined}
        onSelectSandbox={onSelectSandbox}
        {...props}
      />
    </MemoryRouter>
  )
  return onSelectSandbox
}

describe('ThreadFooter', () => {
  it('shows the branch with its change count and the machine', async () => {
    mount()

    const branch = await screen.findByRole('button', { name: 'Thread details' })
    await waitFor(() => expect(branch.textContent).toContain('feat/parser'))
    expect(branch.textContent).toContain('+1')
    expect(
      screen.getByRole('button', { name: 'Continue on' }).textContent
    ).toContain('This Mac')
  })

  it('moves the chat to a Modal sandbox', async () => {
    const onSelectSandbox = mount()

    fireEvent.click(screen.getByRole('button', { name: 'Continue on' }))
    expect(await screen.findByText('Continue on', { selector: 'div' })).toBeTruthy()
    fireEvent.mouseEnter(await screen.findByRole('button', { name: 'Sandbox' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Modal' }))

    expect(onSelectSandbox).toHaveBeenCalledWith('modal')
    // The chat moved, so the menu is done.
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  })

  it('moves a sandboxed chat back to this machine', async () => {
    const onSelectSandbox = mount({ ...baseSession, sandboxBackend: 'modal' })

    const trigger = screen.getByRole('button', { name: 'Continue on' })
    expect(trigger.textContent).toContain('Modal sandbox')
    fireEvent.click(trigger)
    fireEvent.click(await screen.findByRole('button', { name: /This Mac/ }))

    expect(onSelectSandbox).toHaveBeenCalledWith('builtin')
  })

  it('does nothing when the current machine is picked again', async () => {
    const onSelectSandbox = mount()

    fireEvent.click(screen.getByRole('button', { name: 'Continue on' }))
    fireEvent.click(await screen.findByRole('button', { name: /This Mac/ }))

    expect(onSelectSandbox).not.toHaveBeenCalled()
  })

  it('says when the sandbox is starting', () => {
    mount({ ...baseSession, sandboxBackend: 'modal' }, { sandboxBusy: true })

    expect(
      screen.getByRole('button', { name: 'Continue on' }).textContent
    ).toContain('Starting')
  })

  it('asks the shell to send this chat to the picked remote machine', async () => {
    const seen: OpenRemoteDetail[] = []
    const listener = (event: Event) =>
      seen.push((event as CustomEvent<OpenRemoteDetail>).detail)
    window.addEventListener(OPEN_REMOTE_EVENT, listener)
    mount()

    fireEvent.click(screen.getByRole('button', { name: 'Continue on' }))
    fireEvent.mouseEnter(
      await screen.findByRole('button', { name: 'Remote machine' })
    )
    // The explanation is behind the info icon, not printed under the list.
    expect(screen.queryByText(/Sends this chat there/)).toBeNull()
    fireEvent.focus(
      screen.getByRole('button', { name: 'How a remote machine works' })
    )
    expect(
      (await screen.findAllByText(/Sends this chat there/)).length
    ).toBeGreaterThan(0)
    fireEvent.click(await screen.findByRole('button', { name: /gpu-box/ }))
    window.removeEventListener(OPEN_REMOTE_EVENT, listener)

    expect(seen).toEqual([
      { sshTarget: 'dev@10.0.0.5', continueSessionId: 'chat_1' }
    ])
  })

  it('leaves the branch out for a chat without a folder', () => {
    mount({ ...baseSession, workspacePath: null })

    expect(screen.queryByRole('button', { name: 'Thread details' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Continue on' })).toBeTruthy()
  })
})
