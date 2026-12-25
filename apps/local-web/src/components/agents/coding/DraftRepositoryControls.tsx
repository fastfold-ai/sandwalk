import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import { useEffect } from 'react'

import { BranchPicker } from '@/components/agents/coding/BranchPicker'
import { RepositoryPicker } from '@/components/agents/coding/RepositoryPicker'
import { RunOnPicker } from '@/components/agents/coding/RunOnPicker'
import { useCodingFeatures } from '@/hooks/useCodingFeatures'
import {
  rememberedDraftRepositoryId,
  useDraftRepository
} from '@/lib/draft-repository'

/**
 * Repository, branch and machine for the next new chat, shown above the
 * composer before the first message. Hidden unless coding features are on.
 */
export function DraftRepositoryControls({
  client,
  provider = null
}: {
  client: LocalAgentClient
  /** Provider of the model picked in the composer. */
  provider?: string | null
}) {
  const enabled = useCodingFeatures(client)
  const repository = useDraftRepository(state => state.repository)
  const setRepository = useDraftRepository(state => state.setRepository)
  const runOn = useDraftRepository(state => state.runOn)
  const setRunOn = useDraftRepository(state => state.setRunOn)

  // Bring back the repository used last time, but only once the server
  // confirms the folder is still there. A missing one is left unselected.
  useEffect(() => {
    if (!enabled) return
    if (useDraftRepository.getState().repository) return
    const rememberedId = rememberedDraftRepositoryId()
    if (!rememberedId) return
    let cancelled = false
    client
      .listRepositories()
      .then(rows => {
        if (cancelled || useDraftRepository.getState().repository) return
        const found = rows.find(row => row.id === rememberedId && row.exists)
        if (found) setRepository(found)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [client, enabled, setRepository])

  if (!enabled) return null

  return (
    <>
      <RepositoryPicker
        client={client}
        value={repository}
        onChange={setRepository}
      />
      {repository?.isGit ? (
        <BranchPicker
          client={client}
          repository={repository}
          onBranchChange={branch => setRepository({ ...repository, branch })}
        />
      ) : null}
      <RunOnPicker
        client={client}
        value={runOn}
        repositoryName={repository?.name ?? null}
        provider={provider}
        onChange={setRunOn}
      />
    </>
  )
}
