import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import { useEffect, useState } from 'react'

import { codingFeaturesEnabled } from '@/lib/coding-features'

// One health call per client, shared by every component that asks. Several
// pieces of the chat view need the flag and each used to fetch it again.
const cache = new WeakMap<LocalAgentClient, Promise<boolean>>()

function load(client: LocalAgentClient): Promise<boolean> {
  const cached = cache.get(client)
  if (cached) return cached
  const pending = client
    .health()
    .then(health =>
      codingFeaturesEnabled(
        health.capabilities as { codingFeatures?: boolean } | undefined
      )
    )
    .catch(() => {
      // Do not remember a failed check: the server may just be starting.
      cache.delete(client)
      return false
    })
  cache.set(client, pending)
  return pending
}

export function useCodingFeatures(client: LocalAgentClient): boolean {
  const [enabled, setEnabled] = useState(false)

  useEffect(() => {
    let cancelled = false
    void load(client).then(value => {
      if (!cancelled) setEnabled(value)
    })
    return () => {
      cancelled = true
    }
  }, [client])

  return enabled
}
