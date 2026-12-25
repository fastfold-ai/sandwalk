import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentRepository, AgentSession } from '@sandwalk/agent-ui-core'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  chatListedUnderRepository,
  SidebarRepositoriesSection
} from '@/components/agents/session-sidebar/sidebar-repositories-section'
import { useDraftRepository } from '@/lib/draft-repository'

function repository(overrides: Partial<AgentRepository> = {}): AgentRepository {
  return {
    id: 'r1',
    name: 'demo',
    path: '/code/demo',
    exists: true,
    isGit: true,
    branch: 'main',
    createdAt: '2026-01-01T00:00:00Z',
    lastUsedAt: '2026-01-01T00:00:00Z',
    ...overrides
  }
}

function chat(
  id: string,
  workspacePath: string | null,
  title = id
): AgentSession {
  return {
    id,
    title,
    status: 'idle',
    workspacePath,
    lastMessageAt: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z'
  } as AgentSession
}

function makeClient(
  repositories: AgentRepository[],
  coding = true
): LocalAgentClient {
  return {
    health: vi
      .fn()
      .mockResolvedValue({ capabilities: { codingFeatures: coding } }),
    listRepositories: vi.fn().mockResolvedValue(repositories)
  } as unknown as LocalAgentClient
}

beforeEach(() => {
  useDraftRepository.getState().setRepository(null)
})

afterEach(() => {
  cleanup()
})

describe('SidebarRepositoriesSection', () => {
  it('renders nothing with coding features off or with no repositories', async () => {
    const off = makeClient([repository()], false)
    const first = render(
      <SidebarRepositoriesSection
        client={off}
        chats={[]}
        activeSessionId={null}
        onOpenChat={vi.fn()}
        onNewChat={vi.fn()}
      />
    )
    await waitFor(() => expect(off.health).toHaveBeenCalled())
    expect(first.container.textContent).toBe('')
    first.unmount()

    const empty = makeClient([])
    const second = render(
      <SidebarRepositoriesSection
        client={empty}
        chats={[]}
        activeSessionId={null}
        onOpenChat={vi.fn()}
        onNewChat={vi.fn()}
      />
    )
    await waitFor(() => expect(empty.listRepositories).toHaveBeenCalled())
    expect(second.container.textContent).toBe('')
  })

  it('groups chats under the repository they run in and opens one', async () => {
    const onOpenChat = vi.fn()
    render(
      <SidebarRepositoriesSection
        client={makeClient([
          repository(),
          repository({ id: 'r2', name: 'other', path: '/code/other' })
        ])}
        chats={[
          chat('a', '/code/demo', 'Fix login'),
          chat('b', '/code/other', 'Add tests'),
          chat('c', null, 'Scratch chat')
        ]}
        activeSessionId={null}
        onOpenChat={onOpenChat}
        onNewChat={vi.fn()}
      />
    )

    fireEvent.click(await screen.findByTitle('/code/demo'))
    expect(screen.getByText('Fix login')).toBeTruthy()
    // Chats of other repositories, and chats started from scratch, stay out.
    expect(screen.queryByText('Add tests')).toBeNull()
    expect(screen.queryByText('Scratch chat')).toBeNull()

    fireEvent.click(screen.getByText('Fix login'))
    expect(onOpenChat).toHaveBeenCalledWith('a')
  })

  it('opens the repository that holds the chat on screen', async () => {
    render(
      <SidebarRepositoriesSection
        client={makeClient([repository()])}
        chats={[chat('a', '/code/demo', 'Fix login')]}
        activeSessionId="a"
        onOpenChat={vi.fn()}
        onNewChat={vi.fn()}
      />
    )
    expect(await screen.findByText('Fix login')).toBeTruthy()
  })

  it('shows five chats, then the rest on request', async () => {
    const chats = Array.from({ length: 8 }, (_, index) =>
      chat(`c${index}`, '/code/demo', `Chat ${index}`)
    )
    render(
      <SidebarRepositoriesSection
        client={makeClient([repository()])}
        chats={chats}
        activeSessionId={null}
        onOpenChat={vi.fn()}
        onNewChat={vi.fn()}
      />
    )

    fireEvent.click(await screen.findByTitle('/code/demo'))
    expect(screen.getByText('Chat 4')).toBeTruthy()
    expect(screen.queryByText('Chat 5')).toBeNull()
    fireEvent.click(screen.getByText('Show 3 more'))
    expect(screen.getByText('Chat 7')).toBeTruthy()
  })

  it('starts a new chat in a repository', async () => {
    const onNewChat = vi.fn()
    render(
      <SidebarRepositoriesSection
        client={makeClient([repository()])}
        chats={[]}
        activeSessionId={null}
        onOpenChat={vi.fn()}
        onNewChat={onNewChat}
      />
    )

    fireEvent.click(
      await screen.findByRole('button', { name: 'New chat in demo' })
    )
    expect(onNewChat).toHaveBeenCalled()
    expect(useDraftRepository.getState().repository?.id).toBe('r1')
  })

  it('marks a repository whose folder is gone and offers no new chat there', async () => {
    render(
      <SidebarRepositoriesSection
        client={makeClient([repository({ exists: false })])}
        chats={[]}
        activeSessionId={null}
        onOpenChat={vi.fn()}
        onNewChat={vi.fn()}
      />
    )

    fireEvent.click(await screen.findByTitle('/code/demo'))
    expect(screen.getByText('Folder is missing.')).toBeTruthy()
    expect(
      (
        screen.getByRole('button', {
          name: 'New chat in demo'
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
  })

  it('keeps a repository chat out of the date list', () => {
    const paths = new Set(['/code/demo'])
    expect(chatListedUnderRepository(chat('a', '/code/demo'), paths)).toBe(true)
    expect(chatListedUnderRepository(chat('b', null), paths)).toBe(false)
  })

  it('leaves an archived repository chat for the Archived section', async () => {
    const archived = {
      ...chat('a', '/code/demo', 'Old chat'),
      organizeLabel: 'archive' as const
    }
    render(
      <SidebarRepositoriesSection
        client={makeClient([repository()])}
        chats={[archived]}
        activeSessionId={null}
        onOpenChat={vi.fn()}
        onNewChat={vi.fn()}
      />
    )
    fireEvent.click(await screen.findByTitle('/code/demo'))
    expect(screen.queryByText('Old chat')).toBeNull()
    expect(screen.getByText('No chats here yet.')).toBeTruthy()
  })

  it('opens the same thread menu as a regular chat', async () => {
    const updateSession = vi.fn()
    render(
      <SidebarRepositoriesSection
        client={makeClient([repository()])}
        chats={[chat('a', '/code/demo', 'Fix login')]}
        activeSessionId="a"
        onOpenChat={vi.fn()}
        onNewChat={vi.fn()}
        chatActions={{
          projects: [],
          navigate: vi.fn() as never,
          selectedSessionIds: new Set(),
          threadMenuOpenId: 'a',
          activityBySessionId: {},
          attentionIds: new Set(),
          selectSessionRange: vi.fn(),
          toggleSessionSelected: vi.fn(),
          setSelectionAnchorId: vi.fn(),
          openSessionTab: vi.fn(),
          prefetchSessionMessages: vi.fn(),
          setThreadMenuOpenId: vi.fn(),
          openRenameDialog: vi.fn(),
          updateSession,
          exportTranscript: vi.fn(),
          setDeleteTarget: vi.fn(),
          setCollapsedSidebarSections: vi.fn(),
          setTabColor: vi.fn()
        }}
      />
    )

    expect(await screen.findByRole('button', { name: 'Thread options' })).toBeTruthy()
    expect(screen.getByText('Rename chat…')).toBeTruthy()
    expect(screen.getByText('Pin')).toBeTruthy()
    expect(screen.getByText('Archive')).toBeTruthy()
    expect(screen.getByText('Delete')).toBeTruthy()
    fireEvent.click(screen.getByText('Pin'))
    expect(updateSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a' }),
      { organizeLabel: 'pinned' }
    )
  })

  it('shows the folder, and keeps the arrow for hover', async () => {
    const { container } = render(
      <SidebarRepositoriesSection
        client={makeClient([repository()])}
        chats={[]}
        activeSessionId={null}
        onOpenChat={vi.fn()}
        onNewChat={vi.fn()}
      />
    )
    await screen.findByTitle('/code/demo')
    const row = container.querySelector('[title="/code/demo"]')
    expect(row?.querySelector('.lucide-folder')).toBeTruthy()
    expect(
      row?.querySelector('.lucide-chevron-right')?.getAttribute('class')
    ).toContain('opacity-0')
  })

  it('collapses the whole section', async () => {
    render(
      <SidebarRepositoriesSection
        client={makeClient([repository()])}
        chats={[]}
        activeSessionId={null}
        onOpenChat={vi.fn()}
        onNewChat={vi.fn()}
      />
    )
    fireEvent.click(
      await screen.findByRole('button', { name: 'Collapse Repositories' })
    )
    expect(screen.queryByTitle('/code/demo')).toBeNull()
  })
})
