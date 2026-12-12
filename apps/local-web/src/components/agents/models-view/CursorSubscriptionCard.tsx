import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import { useMemo } from 'react'

import { PlanSubscriptionCard } from '@/components/agents/models-view/PlanSubscriptionCard'

/** Cursor plan via the official Cursor CLI. Installs the CLI when it is missing. */
export function CursorSubscriptionCard({
  client,
  onChanged
}: {
  client: LocalAgentClient
  onChanged?: () => void | Promise<void>
}) {
  const api = useMemo(
    () => ({
      list: () => client.listCursorAccounts(),
      start: () => client.startCursorLogin(),
      cancel: () => client.cancelCursorLogin(),
      logout: () => client.logoutCursor()
    }),
    [client]
  )
  return (
    <PlanSubscriptionCard
      name="Cursor"
      provider="cursor-plan"
      cliName="the Cursor CLI"
      icon={<img src="/cursor.svg" alt="" className="size-4 dark:invert" />}
      api={api}
      allowAnother={false}
      limitation="Chats run through the Cursor CLI in read-only ask mode. Sandwalk tools are not included, and the model does not see this project. Use another provider's API key when you need those."
      onChanged={onChanged}
    />
  )
}
