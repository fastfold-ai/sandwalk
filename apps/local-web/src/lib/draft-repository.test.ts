import type { AgentRepository } from '@sandwalk/agent-ui-core'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  draftRepositoryPath,
  draftSandboxBackend,
  rememberedDraftRepositoryId,
  useDraftRepository
} from './draft-repository'
import {
  OPEN_REMOTE_EVENT,
  type OpenRemoteDetail,
  requestOpenRemote
} from './open-remote'

const demo: AgentRepository = {
  id: 'r1',
  name: 'demo',
  path: '/code/demo',
  exists: true,
  isGit: true,
  branch: 'main',
  createdAt: '2026-01-01T00:00:00Z',
  lastUsedAt: '2026-01-01T00:00:00Z'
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
})

describe('draft repository', () => {
  it('starts from scratch on this machine', () => {
    expect(draftRepositoryPath()).toBeNull()
    expect(draftSandboxBackend()).toBe('builtin')
    expect(rememberedDraftRepositoryId()).toBeNull()
  })

  it('gives the picked folder and remembers only its id', () => {
    useDraftRepository.getState().setRepository(demo)
    expect(draftRepositoryPath()).toBe('/code/demo')
    expect(rememberedDraftRepositoryId()).toBe('r1')

    useDraftRepository.getState().setRepository(null)
    expect(draftRepositoryPath()).toBeNull()
    expect(rememberedDraftRepositoryId()).toBeNull()
  })

  it('never hands out a folder that is missing on disk', () => {
    useDraftRepository.getState().setRepository({ ...demo, exists: false })
    expect(draftRepositoryPath()).toBeNull()
  })

  it('maps the run target to a sandbox backend', () => {
    useDraftRepository.getState().setRunOn('modal')
    expect(draftSandboxBackend()).toBe('modal')
    useDraftRepository.getState().setRunOn('local')
    expect(draftSandboxBackend()).toBe('builtin')
  })
})

describe('requestOpenRemote', () => {
  it('raises an event with the SSH target, or null for the plain dialog', () => {
    const listener = vi.fn()
    window.addEventListener(OPEN_REMOTE_EVENT, listener)
    requestOpenRemote('dev@host')
    requestOpenRemote()
    requestOpenRemote('dev@host', 'chat_1')
    window.removeEventListener(OPEN_REMOTE_EVENT, listener)

    const details = listener.mock.calls.map(
      call => (call[0] as CustomEvent<OpenRemoteDetail>).detail
    )
    expect(details).toEqual([
      { sshTarget: 'dev@host', continueSessionId: null },
      { sshTarget: null, continueSessionId: null },
      // A chat to send to the machine once it is connected.
      { sshTarget: 'dev@host', continueSessionId: 'chat_1' }
    ])
  })
})
