import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentSession } from '@sandwalk/agent-ui-core'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SessionRepoBar } from '@/components/agents/coding/SessionRepoBar'

vi.mock('@/hooks/useCodingFeatures', () => ({
  useCodingFeatures: () => true
}))

afterEach(() => {
  cleanup()
})

const session = {
  id: 'chat_1',
  title: 'Chat',
  workspacePath: '/Users/dev/sandwalk-landing',
  worktreePath: null,
  branch: null
} as AgentSession

describe('SessionRepoBar', () => {
  it('shows the repository and the branch from git status', async () => {
    const client = {
      gitStatus: vi.fn().mockResolvedValue({
        branch: 'main',
        dirty: true,
        ahead: 1,
        behind: 0,
        files: [{ code: 'M', path: 'a.ts' }, { code: 'M', path: 'b.ts' }]
      })
    } as unknown as LocalAgentClient

    render(<SessionRepoBar client={client} session={session} />)

    expect(screen.getByText('sandwalk-landing')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('main')).toBeTruthy())
    expect(screen.getByText('+2')).toBeTruthy()
    expect(screen.getByText('↑1')).toBeTruthy()
  })

  it('shows the draft repository before the chat exists', () => {
    const client = { gitStatus: vi.fn() } as unknown as LocalAgentClient
    render(
      <SessionRepoBar
        client={client}
        session={null}
        draftName="sandwalk-coding"
        draftBranch="coding"
      />
    )
    expect(screen.getByText('sandwalk-coding')).toBeTruthy()
    expect(screen.getByText('coding')).toBeTruthy()
    expect(client.gitStatus).not.toHaveBeenCalled()
  })
})
