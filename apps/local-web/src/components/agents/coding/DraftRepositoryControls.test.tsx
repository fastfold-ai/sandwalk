import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentRepository } from '@sandwalk/agent-ui-core'
import {
  cleanup,
  fireEvent,
  render as renderBare,
  screen,
  waitFor
} from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DraftRepositoryControls } from '@/components/agents/coding/DraftRepositoryControls'
import {
  draftRepositoryPath,
  useDraftRepository
} from '@/lib/draft-repository'

const toastError = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { error: toastError } }))

// The run-target picker links to settings, so it needs a router.
function render(ui: ReactElement) {
  return renderBare(<MemoryRouter>{ui}</MemoryRouter>)
}

function repository(overrides: Partial<AgentRepository> = {}): AgentRepository {
  return {
    id: 'r1',
    name: 'demo',
    path: '/Users/dev/code/demo',
    exists: true,
    isGit: true,
    branch: 'main',
    createdAt: '2026-01-01T00:00:00Z',
    lastUsedAt: '2026-01-01T00:00:00Z',
    ...overrides
  }
}

function makeClient(overrides: Record<string, unknown> = {}) {
  const demo = repository()
  return {
    health: vi.fn().mockResolvedValue({ capabilities: { codingFeatures: true } }),
    listRepositories: vi.fn().mockResolvedValue([demo]),
    addRepository: vi.fn().mockResolvedValue(demo),
    removeRepository: vi.fn().mockResolvedValue({ removed: true }),
    getSandboxSettings: vi.fn().mockResolvedValue({ modalConfigured: true }),
    listSshHosts: vi.fn().mockResolvedValue([]),
    repositoryBranches: vi.fn().mockResolvedValue({
      isGit: true,
      current: 'main',
      dirty: false,
      branches: ['main', 'feature']
    }),
    switchRepositoryBranch: vi.fn().mockResolvedValue({
      isGit: true,
      current: 'feature',
      dirty: false,
      branches: ['feature', 'main']
    }),
    ...overrides
  } as unknown as LocalAgentClient & Record<string, ReturnType<typeof vi.fn>>
}

function installMemoryLocalStorage() {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key)
  })
}

beforeEach(() => {
  installMemoryLocalStorage()
  useDraftRepository.getState().setRepository(null)
  useDraftRepository.getState().setRunOn('local')
  toastError.mockClear()
})

afterEach(() => {
  cleanup()
})

describe('DraftRepositoryControls', () => {
  it('renders nothing when coding features are off', async () => {
    const client = makeClient({
      health: vi.fn().mockResolvedValue({ capabilities: {} })
    })
    const { container } = render(<DraftRepositoryControls client={client} />)
    await waitFor(() => expect(client.health).toHaveBeenCalled())
    expect(container.textContent).toBe('')
  })

  it('restores the repository used last time once the server confirms it', async () => {
    const client = makeClient()
    useDraftRepository.getState().setRepository(repository())
    // A new launch: the id is remembered, the repository is not loaded yet.
    useDraftRepository.setState({ repository: null })
    render(<DraftRepositoryControls client={client} />)

    await waitFor(() =>
      expect(draftRepositoryPath()).toBe('/Users/dev/code/demo')
    )
    expect(
      (await screen.findByRole('button', { name: 'Repository' })).textContent
    ).toContain('demo')
  })

  it('does not restore a remembered repository whose folder is gone', async () => {
    const client = makeClient({
      listRepositories: vi
        .fn()
        .mockResolvedValue([repository({ exists: false })])
    })
    useDraftRepository.getState().setRepository(repository())
    useDraftRepository.setState({ repository: null })
    render(<DraftRepositoryControls client={client} />)

    await waitFor(() => expect(client.listRepositories).toHaveBeenCalled())
    expect(draftRepositoryPath()).toBeNull()
    expect(
      (await screen.findByRole('button', { name: 'Repository' })).textContent
    ).toContain('Start from scratch')
  })

  it('starts from scratch, then picks a repository and shows its branch', async () => {
    const client = makeClient()
    render(<DraftRepositoryControls client={client} />)

    const trigger = await screen.findByRole('button', { name: 'Repository' })
    expect(trigger.textContent).toContain('Start from scratch')
    expect(screen.queryByRole('button', { name: 'Branch' })).toBeNull()
    expect(draftRepositoryPath()).toBeNull()

    fireEvent.click(trigger)
    fireEvent.click(await screen.findByTitle('/Users/dev/code/demo'))

    await waitFor(() =>
      expect(client.addRepository).toHaveBeenCalledWith('/Users/dev/code/demo')
    )
    expect(draftRepositoryPath()).toBe('/Users/dev/code/demo')
    const branch = await screen.findByRole('button', { name: 'Branch' })
    expect(branch.textContent).toContain('main')
  })

  it('adds a folder from a pasted path', async () => {
    const client = makeClient({ listRepositories: vi.fn().mockResolvedValue([]) })
    render(<DraftRepositoryControls client={client} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Repository' }))
    fireEvent.change(await screen.findByPlaceholderText(/paste a folder path or git URL/), {
      target: { value: '~/code/demo' }
    })
    fireEvent.click(await screen.findByText('Add folder ~/code/demo'))

    await waitFor(() =>
      expect(client.addRepository).toHaveBeenCalledWith('~/code/demo')
    )
    expect(draftRepositoryPath()).toBe('/Users/dev/code/demo')
  })

  it('clones a pasted git URL and selects the checkout', async () => {
    const cloned = repository({ id: 'r9', name: 'widgets', path: '/srv/widgets' })
    const client = makeClient({
      listRepositories: vi.fn().mockResolvedValue([]),
      cloneRepository: vi.fn().mockResolvedValue(cloned)
    })
    render(<DraftRepositoryControls client={client} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Repository' }))
    fireEvent.change(
      await screen.findByPlaceholderText(/paste a folder path or git URL/),
      { target: { value: 'git@github.com:acme/widgets.git' } }
    )
    fireEvent.click(
      await screen.findByText('Clone git@github.com:acme/widgets.git')
    )

    await waitFor(() =>
      expect(client.cloneRepository).toHaveBeenCalledWith(
        'git@github.com:acme/widgets.git'
      )
    )
    expect(client.addRepository).not.toHaveBeenCalled()
    expect(draftRepositoryPath()).toBe('/srv/widgets')
  })

  it('shows why a clone failed and keeps the choice empty', async () => {
    const client = makeClient({
      listRepositories: vi.fn().mockResolvedValue([]),
      cloneRepository: vi
        .fn()
        .mockRejectedValue(
          new Error(
            'FastFold Agent API 400: {"detail":"Repository not found."}'
          )
        )
    })
    render(<DraftRepositoryControls client={client} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Repository' }))
    fireEvent.change(
      await screen.findByPlaceholderText(/paste a folder path or git URL/),
      { target: { value: 'https://github.com/acme/missing.git' } }
    )
    fireEvent.click(
      await screen.findByText('Clone https://github.com/acme/missing.git')
    )

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Repository not found.')
    )
    expect(draftRepositoryPath()).toBeNull()
  })

  it('reports a folder that cannot be opened and keeps the choice empty', async () => {
    const client = makeClient({
      listRepositories: vi.fn().mockResolvedValue([]),
      addRepository: vi
        .fn()
        .mockRejectedValue(
          new Error(
            'FastFold Agent API 400: {"detail":"Folder does not exist: /nope"}'
          )
        )
    })
    render(<DraftRepositoryControls client={client} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Repository' }))
    fireEvent.change(await screen.findByPlaceholderText(/paste a folder path or git URL/), {
      target: { value: '/nope' }
    })
    fireEvent.click(await screen.findByText('Add folder /nope'))

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Folder does not exist: /nope')
    )
    expect(draftRepositoryPath()).toBeNull()
  })

  it('forgets a repository and clears it when it was selected', async () => {
    const client = makeClient()
    useDraftRepository.getState().setRepository(repository())
    render(<DraftRepositoryControls client={client} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Repository' }))
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remove demo from the list' })
    )

    await waitFor(() => expect(client.removeRepository).toHaveBeenCalledWith('r1'))
    await waitFor(() => expect(draftRepositoryPath()).toBeNull())
  })

  it('does not offer a missing folder', async () => {
    const client = makeClient({
      listRepositories: vi
        .fn()
        .mockResolvedValue([repository({ exists: false })])
    })
    render(<DraftRepositoryControls client={client} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Repository' }))
    const row = await screen.findByTitle('/Users/dev/code/demo')
    expect((row as HTMLButtonElement).disabled).toBe(true)
    expect(row.textContent).toContain('Folder is missing')
  })

  it('switches branch and reflects it on the trigger', async () => {
    const client = makeClient()
    useDraftRepository.getState().setRepository(repository())
    render(<DraftRepositoryControls client={client} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Branch' }))
    fireEvent.click(await screen.findByRole('button', { name: 'feature' }))

    await waitFor(() =>
      expect(client.switchRepositoryBranch).toHaveBeenCalledWith(
        'r1',
        'feature',
        false
      )
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Branch' }).textContent
      ).toContain('feature')
    )
  })

  it('creates a branch from a new name', async () => {
    const client = makeClient({
      switchRepositoryBranch: vi.fn().mockResolvedValue({
        isGit: true,
        current: 'topic',
        dirty: false,
        branches: ['topic', 'main', 'feature']
      })
    })
    useDraftRepository.getState().setRepository(repository())
    render(<DraftRepositoryControls client={client} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Branch' }))
    fireEvent.change(await screen.findByPlaceholderText(/name a new branch/), {
      target: { value: 'topic' }
    })
    fireEvent.click(await screen.findByText('Create branch topic'))

    await waitFor(() =>
      expect(client.switchRepositoryBranch).toHaveBeenCalledWith(
        'r1',
        'topic',
        true
      )
    )
  })

  it('shows why git refused a switch and keeps the current branch', async () => {
    const client = makeClient({
      switchRepositoryBranch: vi
        .fn()
        .mockRejectedValue(
          new Error(
            'FastFold Agent API 409: {"detail":"Your local changes would be overwritten by checkout"}'
          )
        )
    })
    useDraftRepository.getState().setRepository(repository())
    render(<DraftRepositoryControls client={client} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Branch' }))
    fireEvent.click(await screen.findByRole('button', { name: 'feature' }))

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'Your local changes would be overwritten by checkout'
      )
    )
    expect(useDraftRepository.getState().repository?.branch).toBe('main')
  })

  it('hides the branch picker for a folder that is not a git repository', async () => {
    const client = makeClient()
    useDraftRepository
      .getState()
      .setRepository(repository({ isGit: false, branch: null }))
    render(<DraftRepositoryControls client={client} />)

    await screen.findByRole('button', { name: 'Repository' })
    expect(screen.queryByRole('button', { name: 'Branch' })).toBeNull()
  })
})
