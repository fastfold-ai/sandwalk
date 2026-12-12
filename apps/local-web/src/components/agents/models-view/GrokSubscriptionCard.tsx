import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import { useMemo } from 'react'

import { PlanSubscriptionCard } from '@/components/agents/models-view/PlanSubscriptionCard'

/** Grok plan via xAI's official Grok CLI, or an xAI API key, in one card. */
export function GrokSubscriptionCard({
  client,
  onChanged
}: {
  client: LocalAgentClient
  onChanged?: () => void | Promise<void>
}) {
  const api = useMemo(
    () => ({
      list: () => client.listGrokAccounts(),
      start: () => client.startGrokLogin(),
      cancel: () => client.cancelGrokLogin(),
      logout: () => client.logoutGrok()
    }),
    [client]
  )
  return (
    <PlanSubscriptionCard
      name="Grok"
      provider="grok-plan"
      cliName="the Grok CLI"
      icon={<img src="/xai.png" alt="" className="size-4 dark:invert" />}
      api={api}
      apiKey={{ integrationKey: 'xai', label: 'xAI' }}
      limitation="Chats run through the Grok CLI in a read-only sandbox. Sandwalk tools are not included, and there is no Fast toggle. Use an xAI API key when you need those."
      onChanged={onChanged}
    />
  )
}
