import type { AgentRepository } from '@sandwalk/agent-ui-core'
import { create } from 'zustand'

/** Where the next new chat runs its tools. */
export type DraftRunTarget = 'local' | 'modal'

const REPOSITORY_ID_KEY = 'sandwalk.draft.repositoryId'

/**
 * Choices made above the draft composer, before a chat exists: the
 * repository to work in and the machine to run on. They live here until the
 * first message creates the session.
 *
 * Only the repository id is stored across launches. The repository itself is
 * loaded again and checked before use, because a stored path could point at
 * a folder that has since been moved, and creating a chat there would fail.
 */
type DraftRepositoryState = {
  repository: AgentRepository | null
  runOn: DraftRunTarget
  setRepository: (repository: AgentRepository | null) => void
  setRunOn: (runOn: DraftRunTarget) => void
}

function storeRepositoryId(id: string | null) {
  try {
    if (id) localStorage.setItem(REPOSITORY_ID_KEY, id)
    else localStorage.removeItem(REPOSITORY_ID_KEY)
  } catch {
    // Private mode or a full quota: the choice still holds for this run.
  }
}

/** Repository picked in an earlier run, to restore once it is verified. */
export function rememberedDraftRepositoryId(): string | null {
  try {
    return localStorage.getItem(REPOSITORY_ID_KEY)
  } catch {
    return null
  }
}

export const useDraftRepository = create<DraftRepositoryState>(set => ({
  repository: null,
  runOn: 'local',
  setRepository: repository => {
    storeRepositoryId(repository?.id ?? null)
    set(state => (state.repository === repository ? state : { repository }))
  },
  setRunOn: runOn => set(state => (state.runOn === runOn ? state : { runOn }))
}))

/** Folder the next new chat should run in, or null to start from scratch. */
export function draftRepositoryPath(): string | null {
  const repository = useDraftRepository.getState().repository
  return repository && repository.exists ? repository.path : null
}

/** Sandbox backend for the next new chat. */
export function draftSandboxBackend(): 'builtin' | 'modal' {
  return useDraftRepository.getState().runOn === 'modal' ? 'modal' : 'builtin'
}
