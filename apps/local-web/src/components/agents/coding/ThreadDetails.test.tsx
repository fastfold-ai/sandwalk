import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentSession } from '@sandwalk/agent-ui-core'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ThreadDetails } from '@/components/agents/coding/ThreadDetails'

afterEach(() => {
  cleanup()
})

const session = {
  id: 's1',
  title: 'Chat',
  status: 'idle',
  organizeLabel: null,
  projectId: null,
  specialistId: null,
  workspacePath: '/tmp/repo',
  lastMessageAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z'
} as AgentSession

function client(): LocalAgentClient {
  return {
    gitStatus: vi.fn().mockResolvedValue({
      branch: 'main',
      dirty: false,
      ahead: 0,
      behind: 0,
      files: []
    })
  } as unknown as LocalAgentClient
}

describe('ThreadDetails', () => {
  it('closes on Escape and on a click outside the panel', async () => {
    render(
      <div>
        <button type="button">Outside</button>
        <ThreadDetails
          client={client()}
          session={session}
          onOpenDiff={() => undefined}
        />
      </div>
    )

    // The control appears once git reports a branch.
    fireEvent.click(await screen.findByRole('button', { name: 'Thread details' }))
    expect(await screen.findByText('Current checkout')).toBeTruthy()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByText('Current checkout')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Thread details' }))
    expect(await screen.findByText('Current checkout')).toBeTruthy()

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }))
    expect(screen.queryByText('Current checkout')).toBeNull()
  })

  it('is not shown for a folder that is not a git checkout', async () => {
    const plain = {
      gitStatus: vi.fn().mockResolvedValue({ branch: null, files: [] })
    } as unknown as LocalAgentClient
    render(
      <ThreadDetails client={plain} session={session} onOpenDiff={() => undefined} />
    )

    await waitFor(() => expect(plain.gitStatus).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Thread details' })).toBeNull()
  })
})
