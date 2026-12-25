import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  RunOnPicker,
  runsItsOwnTools,
  thisMachineLabel
} from '@/components/agents/coding/RunOnPicker'
import { OPEN_REMOTE_EVENT } from '@/lib/open-remote'

const MODAL_SETTINGS = {
  backend: 'builtin',
  modalApp: 'sandwalk',
  cpuImage: 'python:3.12-slim',
  gpuImage: 'pytorch/pytorch:2.4.0-cuda12.4-cudnn9-runtime',
  pipPackages: '',
  computeType: 'cpu',
  gpuClass: 'T4',
  cpuCores: 2,
  ramGb: 8,
  idleTtlSeconds: 600,
  maxLifetimeSeconds: 1800,
  modalConfigured: true
}

const desktop = vi.hoisted(() => ({ tauri: true, os: 'macos' }))
const backend = vi.hoisted(() => ({ url: 'http://127.0.0.1:8787' }))

vi.mock('@/lib/desktop', () => ({
  isTauri: () => desktop.tauri,
  platformOS: () => desktop.os
}))
vi.mock('@/lib/backend-url', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/backend-url')>()),
  readStoredBackendUrl: () => backend.url
}))
vi.mock('@/lib/remote-hostname', () => ({
  readCachedRemoteHostname: (url: string) =>
    url.includes('40123') ? 'gpu-box' : null
}))

function makeClient(overrides: Record<string, unknown> = {}) {
  return {
    getSandboxSettings: vi.fn().mockResolvedValue(MODAL_SETTINGS),
    updateSandboxSettings: vi
      .fn()
      .mockImplementation(async changes => ({ ...MODAL_SETTINGS, ...changes })),
    listSshHosts: vi.fn().mockResolvedValue([
      { id: 'h1', alias: 'gpu-box', host: '10.0.0.5', user: 'dev' },
      { id: 'h2', alias: 'build', host: 'build.internal', user: null }
    ]),
    ...overrides
  } as unknown as LocalAgentClient & Record<string, ReturnType<typeof vi.fn>>
}

function Path() {
  return <span data-testid="path">{useLocation().pathname}</span>
}

function mount(
  client: LocalAgentClient,
  value: 'local' | 'modal' = 'local',
  onChange = vi.fn()
) {
  render(
    <MemoryRouter>
      <RunOnPicker client={client} value={value} onChange={onChange} />
      <Path />
    </MemoryRouter>
  )
  return onChange
}

/** Open the menu, then a submenu by hovering its row, as a mouse would. */
async function hover(name: 'Sandbox' | 'Remote machine') {
  fireEvent.click(screen.getByRole('button', { name: /^(Run on|Continue on)$/ }))
  fireEvent.mouseEnter(await screen.findByRole('button', { name }))
  return screen.findByRole('menu', { name })
}

beforeEach(() => {
  desktop.tauri = true
  desktop.os = 'macos'
  backend.url = 'http://127.0.0.1:8787'
})

afterEach(() => {
  cleanup()
})

describe('thisMachineLabel', () => {
  it('names the local machine by platform', () => {
    expect(thisMachineLabel()).toBe('This Mac')
    desktop.os = 'windows'
    expect(thisMachineLabel()).toBe('This PC')
    desktop.os = 'linux'
    expect(thisMachineLabel()).toBe('This PC')
  })

  it('names the remote machine in a window connected to one', () => {
    backend.url = 'http://127.0.0.1:40123'
    expect(thisMachineLabel()).toBe('gpu-box')
    backend.url = 'http://10.0.0.9:8787'
    expect(thisMachineLabel()).toBe('Remote machine')
  })
})

describe('RunOnPicker', () => {
  it('defaults to this machine and switches to the Modal sandbox', async () => {
    const onChange = mount(makeClient())

    expect(
      screen.getByRole('button', { name: 'Run on' }).textContent
    ).toContain('This Mac')
    await hover('Sandbox')
    fireEvent.click(await screen.findByRole('button', { name: 'Modal' }))

    expect(onChange).toHaveBeenCalledWith('modal')
  })

  it('opens a submenu on hover and closes it over a plain row', async () => {
    mount(makeClient())

    await hover('Sandbox')
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Remote machine' }))
    expect(screen.getByRole('menu', { name: 'Remote machine' })).toBeTruthy()
    expect(screen.queryByRole('menu', { name: 'Sandbox' })).toBeNull()

    fireEvent.mouseEnter(screen.getByRole('button', { name: 'This Mac' }))
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('marks the current choice with a check, not a second highlight', async () => {
    mount(makeClient())
    fireEvent.click(screen.getByRole('button', { name: 'Run on' }))

    const current = await screen.findByRole('button', { name: 'This Mac' })
    expect(current.querySelector('svg.lucide-check')).toBeTruthy()
    // Only hover colours a row, so two rows never look selected at once.
    expect(current.className).not.toMatch(/(^|\s)bg-muted/)
    expect(screen.queryByText(/A clean cloud machine|Works on a copy/)).toBeNull()
  })

  it('explains what the sandbox does with a picked repository', async () => {
    render(
      <MemoryRouter>
        <RunOnPicker
          client={makeClient()}
          value="modal"
          repositoryName="demo"
          onChange={vi.fn()}
        />
      </MemoryRouter>
    )
    await hover('Sandbox')
    expect(await screen.findByText(/without git history/)).toBeTruthy()
  })

  it('says the sandbox is unused when the model runs its own tools', async () => {
    render(
      <MemoryRouter>
        <RunOnPicker
          client={makeClient()}
          value="modal"
          repositoryName="demo"
          provider="opencode-plan"
          onChange={vi.fn()}
        />
      </MemoryRouter>
    )
    await hover('Sandbox')
    expect(await screen.findByText('Not used by this model')).toBeTruthy()
    expect(screen.getByText(/runs its own tools on This Mac/)).toBeTruthy()
    // The copy-in, copy-back note would be untrue here, so it is not shown.
    expect(screen.queryByText(/without git history/)).toBeNull()
  })

  it('knows which providers run their own tools', () => {
    expect(runsItsOwnTools('opencode-plan')).toBe(true)
    expect(runsItsOwnTools('claude-plan')).toBe(true)
    expect(runsItsOwnTools('anthropic')).toBe(false)
    expect(runsItsOwnTools(null)).toBe(false)
  })

  it('shows the sandbox as the current target', () => {
    mount(makeClient(), 'modal')
    expect(
      screen.getByRole('button', { name: 'Run on' }).textContent
    ).toContain('Modal sandbox')
  })

  it('sends the user to set Modal up instead of picking it when not connected', async () => {
    const onChange = mount(
      makeClient({
        getSandboxSettings: vi.fn().mockResolvedValue({ modalConfigured: false })
      })
    )

    await hover('Sandbox')
    fireEvent.click(await screen.findByText('Set up'))

    expect(onChange).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.getByTestId('path').textContent).toBe(
        '/dashboard/agent/sandbox'
      )
    )
  })

  it('treats a failed settings check as not connected', async () => {
    mount(
      makeClient({
        getSandboxSettings: vi.fn().mockRejectedValue(new Error('offline'))
      })
    )
    await hover('Sandbox')
    expect(await screen.findByText('Not connected')).toBeTruthy()
  })

  it('lists SSH hosts and asks the shell to connect to the picked one', async () => {
    const seen: Array<string | null | undefined> = []
    const listener = (event: Event) =>
      seen.push((event as CustomEvent<{ sshTarget?: string | null }>).detail.sshTarget)
    window.addEventListener(OPEN_REMOTE_EVENT, listener)
    const onChange = mount(makeClient())

    await hover('Remote machine')
    fireEvent.change(await screen.findByPlaceholderText(/Search remote machines/), {
      target: { value: 'gpu' }
    })
    expect(screen.queryByTitle('build.internal')).toBeNull()
    fireEvent.click(await screen.findByTitle('dev@10.0.0.5'))

    expect(seen).toEqual(['dev@10.0.0.5'])
    // A remote machine opens its own window; this chat's target is unchanged.
    expect(onChange).not.toHaveBeenCalled()
    window.removeEventListener(OPEN_REMOTE_EVENT, listener)
  })

  it('opens the SSH dialog with no host from "Connect via SSH"', async () => {
    const seen: Array<string | null | undefined> = []
    const listener = (event: Event) =>
      seen.push((event as CustomEvent<{ sshTarget?: string | null }>).detail.sshTarget)
    window.addEventListener(OPEN_REMOTE_EVENT, listener)
    mount(makeClient({ listSshHosts: vi.fn().mockResolvedValue([]) }))

    await hover('Remote machine')
    expect(await screen.findByText('No remote machines yet.')).toBeTruthy()
    fireEvent.click(screen.getByText('Connect via SSH'))

    expect(seen).toEqual([null])
    window.removeEventListener(OPEN_REMOTE_EVENT, listener)
  })

  it('hides remote machines outside the desktop app, which cannot open windows', async () => {
    desktop.tauri = false
    const client = makeClient()
    mount(client)

    fireEvent.click(screen.getByRole('button', { name: 'Run on' }))
    expect(await screen.findByRole('button', { name: 'Sandbox' })).toBeTruthy()
    expect(screen.queryByText('Remote machine')).toBeNull()
    expect(client.listSshHosts).not.toHaveBeenCalled()
  })
})

describe('RunOnPicker sandbox settings', () => {
  it('keeps the menu open on Modal and shows its settings there', async () => {
    const onChange = mount(makeClient())
    await hover('Sandbox')
    fireEvent.click(await screen.findByRole('button', { name: 'Modal' }))
    expect(onChange).toHaveBeenCalledWith('modal')
    // Still open, so the user can set the sandbox up right away.
    expect(screen.getByRole('menu', { name: 'Sandbox' })).toBeTruthy()
  })

  it('shows the saved settings and saves a change', async () => {
    const client = makeClient()
    render(
      <MemoryRouter>
        <RunOnPicker client={client} value="modal" onChange={vi.fn()} />
      </MemoryRouter>
    )
    await hover('Sandbox')
    const compute = (await screen.findByLabelText('Compute')) as HTMLSelectElement
    expect(compute.value).toBe('2c8g')

    fireEvent.change(compute, { target: { value: '4c16g' } })
    await waitFor(() =>
      expect(client.updateSandboxSettings).toHaveBeenCalledWith(
        expect.objectContaining({ computeType: 'cpu', cpuCores: 4, ramGb: 16 })
      )
    )
    expect(
      await screen.findByText('Saved. New sandboxes start with these settings.')
    ).toBeTruthy()
  })

  it('switches to a GPU preset', async () => {
    const client = makeClient()
    render(
      <MemoryRouter>
        <RunOnPicker client={client} value="modal" onChange={vi.fn()} />
      </MemoryRouter>
    )
    await hover('Sandbox')
    fireEvent.click(await screen.findByRole('button', { name: 'GPU' }))
    await waitFor(() =>
      expect(client.updateSandboxSettings).toHaveBeenCalledWith(
        expect.objectContaining({ computeType: 'gpu', gpuClass: 'T4' })
      )
    )
  })

  it('says when saving fails', async () => {
    const client = makeClient({
      updateSandboxSettings: vi.fn().mockRejectedValue(new Error('Modal is offline'))
    })
    render(
      <MemoryRouter>
        <RunOnPicker client={client} value="modal" onChange={vi.fn()} />
      </MemoryRouter>
    )
    await hover('Sandbox')
    fireEvent.change(await screen.findByLabelText('Time limit'), {
      target: { value: '3600' }
    })
    expect((await screen.findByRole('alert')).textContent).toBe('Modal is offline')
  })

  it('hides the settings when the model runs its own tools', async () => {
    render(
      <MemoryRouter>
        <RunOnPicker
          client={makeClient()}
          value="modal"
          provider="claude-plan"
          onChange={vi.fn()}
        />
      </MemoryRouter>
    )
    await hover('Sandbox')
    expect(await screen.findByText('Not used by this model')).toBeTruthy()
    expect(screen.queryByTestId('modal-settings')).toBeNull()
  })

  it('hides the settings when Modal is not connected', async () => {
    render(
      <MemoryRouter>
        <RunOnPicker
          client={makeClient({
            getSandboxSettings: vi
              .fn()
              .mockResolvedValue({ ...MODAL_SETTINGS, modalConfigured: false })
          })}
          value="modal"
          onChange={vi.fn()}
        />
      </MemoryRouter>
    )
    await hover('Sandbox')
    expect(await screen.findByText('Not connected')).toBeTruthy()
    expect(screen.queryByTestId('modal-settings')).toBeNull()
  })
})
